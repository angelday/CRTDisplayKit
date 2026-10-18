#!/usr/bin/env python3
"""Check PRG CLI eligibility, encoded pixels, and failure boundaries without UI."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
sys.dont_write_bytecode = True
from verify_cli import write_indexed, write_rgba


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('executable', type=Path)
    parser.add_argument('--output-directory', type=Path, required=True)
    args = parser.parse_args()
    executable = args.executable.resolve()
    work = args.output_directory.resolve()
    work.mkdir(parents=True, exist_ok=True)
    checks = 0

    def invoke(arguments, success=True):
        nonlocal checks
        result = subprocess.run([str(executable), *map(str, arguments)], capture_output=True, text=True)
        assert (result.returncode == 0) == success, (arguments, result.stdout, result.stderr)
        checks += 1
        return result

    def eligibility(source, mode, pixel_width, report):
        invoke(['--check-prg', mode, source, '--bitmap-pixel-width', pixel_width, '--prg-report', report])
        value = json.loads(report.read_text())
        assert value['version'] == 1 and value['mode'] == mode
        return value

    for mode, width, pixel_width in [('hires', 320, 2), ('multicolor', 160, 1), ('multicolor', 320, 2)]:
        source = work / f'{mode}-{width}.png'
        output = source.with_suffix('.prg')
        report = source.with_suffix('.json')
        pixels = []
        for y in range(200):
            for x in range(width):
                cell = y // 8 * 40 + x // (8 if mode == 'hires' else 4 * pixel_width)
                if mode == 'hires':
                    color = (cell + (7 if (x + y * 3) % 5 < 2 else 0)) % 16
                else:
                    slot = (x // pixel_width + y) % 4
                    color = 11 if slot == 0 else (cell + slot) % 11
                pixels.append(color)
        write_indexed(source, width, 200, pixels)
        assert eligibility(source, mode, pixel_width, report)['can_export']
        invoke(['--export-prg', mode, source, output, '--bitmap-pixel-width', pixel_width,
                '--border-color', 6, '--prg-report', report])
        data = output.read_bytes()
        assert data[:2] == b'\x01\x08'
        ram = bytes(0x0801) + data[2:]
        assert ram[0x0810:0x0812] == bytes([mode == 'multicolor', 6])
        for y in range(200):
            for x in range(width):
                logical_x = x if mode == 'hires' else x // pixel_width
                cell_width = 8 if mode == 'hires' else 4
                cell = y // 8 * 40 + logical_x // cell_width
                byte = ram[0x2000 + cell * 8 + y % 8]
                screen = ram[0x0c00 + cell]
                if mode == 'hires':
                    color = screen >> 4 if byte & (0x80 >> (x % 8)) else screen & 15
                else:
                    slot = (byte >> (6 - 2 * (logical_x % 4))) & 3
                    color = [ram[0x0812], screen >> 4, screen & 15, ram[0x1000 + cell]][slot]
                assert color == pixels[y * width + x], (mode, width, x, y)
        # Failed validation must not replace an existing destination.
        invalid = work / f'invalid-{mode}-{width}.png'
        pixels[0] = (pixels[1] + 1) % 16 if mode == 'multicolor' and width == 320 else 15
        if mode == 'hires':
            pixels[1:4] = [1, 2, 3]
        elif width == 160:
            pixels[:4] = [0, 1, 2, 3]
            pixels[width] = 14
        write_indexed(invalid, width, 200, pixels)
        rejected = eligibility(invalid, mode, pixel_width, report)
        assert not rejected['can_export'] and rejected['clash_count'] > 0
        invoke(['--export-prg', mode, invalid, output, '--bitmap-pixel-width', pixel_width,
                '--prg-report', report], success=False)
        assert output.read_bytes() == data

    tiny = work / 'tiny.png'
    write_indexed(tiny, 8, 8, [0] * 64)
    report = work / 'rejected.json'
    assert not eligibility(tiny, 'hires', 2, report)['can_export']
    for alpha in [0, 128]:
        source = work / f'alpha-{alpha}.png'
        write_rgba(source, [(129, 51, 56, alpha)])
        assert not eligibility(source, 'hires', 2, report)['can_export']
    high_color = work / 'high-color.png'
    write_rgba(high_color, [(i, i * 3, i * 7, 255) for i in range(17)])
    assert not eligibility(high_color, 'hires', 2, report)['can_export']
    for arguments in [
        ['--export-prg', 'bad', tiny, work / 'bad.prg'],
        ['--export-prg', 'hires', tiny, work / 'bad.png'],
        ['--export-prg', 'hires', tiny, work / 'bad.prg', '--border-color', 16],
        ['--export-prg', 'hires', tiny, work / 'bad.prg', '--bitmap-pixel-width', 0],
        ['--export-prg', 'hires', tiny, work / 'bad.prg', '--render', '2x'],
        ['--check-prg', 'hires', tiny],
        ['--check-prg', 'hires', tiny, '--prg-report', tiny],
        ['--export-prg', 'hires', tiny, work / 'bad.prg', '--prg-report', work / 'bad.prg'],
    ]:
        invoke(arguments, success=False)
    print(f'PRG CLI verification passed: {checks} invocations; exact pixel round trips for all three layouts.')


if __name__ == '__main__':
    main()
