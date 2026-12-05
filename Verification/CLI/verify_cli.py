#!/usr/bin/env python3

"""Exercise non-UI CLI behavior; optionally compare with a reference executable."""

import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import zlib

COLODORE_PALETTE = bytes.fromhex(
    "000000 ffffff 813338 75cec8 8e3c97 56ac4d 2e2c9b edf171 "
    "8e5029 553800 c46c71 4a4a4a 7b7b7b a9ff9f 706deb b2b2b2"
)
PALETTE = bytes.fromhex(
    "000000 ffffff af3c58 7ef3d6 aa40f5 62d532 2c3dec ffff46 "
    "b7631e 775300 ee7b95 626262 949494 b7ff86 7385ff cdcdcd"
)

DEFAULTS = {
    "version": 1, "brightness": 50, "contrast": 100, "saturation": 50,
    "scan_lines": True, "hanover_bars": False, "chroma_subsampling": True,
    "delay_line": True, "delay_type": "u-only-1084", "chip_revision": "vicii-normal",
}


def write_rgba(path, pixels):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", len(pixels), 1, 8, 6, 0, 0, 0)
    raw = b"\0" + bytes(value for pixel in pixels for value in pixel)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
                     + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def write_indexed(path, width, height, indices):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", width, height, 8, 3, 0, 0, 0)
    raw = b"".join(b"\0" + bytes(indices[y * width:(y + 1) * width]) for y in range(height))
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"PLTE", PALETTE)
                     + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def decode_png(path):
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", path
    chunks = {}
    offset = 8
    while offset < len(data):
        size, kind = struct.unpack(">I4s", data[offset:offset + 8])
        payload = data[offset + 8:offset + 8 + size]
        crc = struct.unpack(">I", data[offset + 8 + size:offset + 12 + size])[0]
        assert crc == zlib.crc32(kind + payload), (path, kind)
        chunks[kind] = chunks.get(kind, b"") + payload
        offset += size + 12
    width, height, depth, color, compression, filtering, interlace = struct.unpack(">IIBBBBB", chunks[b"IHDR"])
    assert (compression, filtering, interlace) == (0, 0, 0)
    assert color in (2, 3, 6) and (depth == 8 or color == 3)
    channels = {2: 3, 3: 1, 6: 4}[color]
    row_length = (width * channels * depth + 7) // 8
    stride = max(1, channels * depth // 8)
    raw = zlib.decompress(chunks[b"IDAT"])
    assert len(raw) == height * (row_length + 1)
    rows = []
    previous = bytearray(row_length)
    for y in range(height):
        start = y * (row_length + 1)
        filter_type = raw[start]
        row = bytearray(raw[start + 1:start + row_length + 1])
        for i in range(row_length):
            left = row[i - stride] if i >= stride else 0
            above = previous[i]
            corner = previous[i - stride] if i >= stride else 0
            if filter_type == 0:
                predictor = 0
            elif filter_type == 1:
                predictor = left
            elif filter_type == 2:
                predictor = above
            elif filter_type == 3:
                predictor = (left + above) // 2
            elif filter_type == 4:
                estimate = left + above - corner
                predictor = min((left, above, corner), key=lambda value: abs(estimate - value))
            else:
                raise AssertionError(f"Unknown PNG filter: {filter_type}")
            row[i] = (row[i] + predictor) % 256
        rows.append(row)
        previous = row
    rgba = bytearray()
    for row in rows:
        for x in range(width):
            if color == 3:
                bit = x * depth
                index = (row[bit // 8] >> (8 - depth - bit % 8)) & ((1 << depth) - 1)
                rgba += chunks[b"PLTE"][index * 3:index * 3 + 3]
                alpha = chunks.get(b"tRNS", b"")
                rgba.append(alpha[index] if index < len(alpha) else 255)
            else:
                pixel = row[x * channels:(x + 1) * channels]
                rgba += pixel[:3]
                rgba.append(pixel[3] if color == 6 else 255)
    return width, height, bytes(rgba), chunks


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("executable", type=Path)
    parser.add_argument("--reference-executable", type=Path)
    parser.add_argument("--output-directory", type=Path)
    options = parser.parse_args()
    executable = options.executable.resolve()
    reference = options.reference_executable.resolve() if options.reference_executable else None
    root = Path(__file__).resolve().parents[2]
    work = options.output_directory.resolve() if options.output_directory else Path(tempfile.mkdtemp(prefix="c64displaykit-cli-"))
    work.mkdir(parents=True, exist_ok=True)
    source = root / "Tests/C64DisplayKitTests/Resources/Goldens/strikeforce-canonical-display-input-320x200.png"
    results = []

    def invoke(arguments, code=0, binary=executable):
        result = subprocess.run([str(binary), *map(str, arguments)], cwd=work, capture_output=True, text=True)
        assert result.returncode == code, (arguments, result.returncode, result.stderr)
        return result

    defaults = json.loads(invoke(["config"]).stdout)
    assert defaults == DEFAULTS
    if reference:
        assert defaults == json.loads(invoke(["config"], binary=reference).stdout)
    assert "--render" in invoke(["--help"]).stdout
    results.extend([{"case": "version-one configuration", "passed": True}, {"case": "help", "passed": True}])
    config_path = work / "display.json"
    config_path.write_text(json.dumps(defaults))

    def image_case(name, arguments, dimensions, indexed=False):
        output = work / f"{name}.png"
        invoke([*arguments, output])
        width, height, rgba, chunks = decode_png(output)
        assert (width, height) == dimensions, name
        assert len(rgba) == width * height * 4
        if indexed:
            assert chunks[b"PLTE"] == PALETTE
            assert chunks[b"IHDR"][8:10] == bytes([4, 3])
        else:
            assert set(rgba[3::4]) == {255}
        if reference:
            other = work / f"reference-{name}.png"
            invoke([*arguments, other], binary=reference)
            assert decode_png(other)[:3] == (width, height, rgba), name
        results.append({"case": name, "passed": True, "width": width, "height": height,
                        "rgbaSHA256": hashlib.sha256(rgba).hexdigest(), "referenceMatch": reference is not None})
        return width, height, rgba, chunks

    image_case("indexed", [source], (320, 200), indexed=True)
    image_case("render-2x", ["--render", "2x", source], (600, 399))
    image_case("render-3x", ["--render", "3x", source], (900, 598))
    image_case("square-3x", ["--render", "3x", "--square-pixels", source], (960, 600))
    configured = image_case("configured", ["--render", "3x", "--config", config_path, source], (900, 598))
    assert configured[:3] == decode_png(work / "render-3x.png")[:3]
    overridden = image_case("config-override", ["--render", "2x", "--config", config_path, "--brightness", "55", source], (600, 399))
    direct = image_case("direct-override", ["--render", "2x", "--brightness", "55", source], (600, 399))
    assert overridden[:3] == direct[:3]
    image_case("calibrated", ["--render", "3x", "--brightness", "55", "--contrast", "95", "--saturation", "60", "--vicii-first-revision", "--hanover-bars", "--delay-type", "full-chroma", source], (900, 598))

    clash_report = work / "multicolor.json"
    checked_png = work / "multicolor.png"
    invoke(["--render", "2x", "--multicolor-report", clash_report, source, checked_png])
    analysis = json.loads(clash_report.read_text())
    assert analysis["version"] == 1 and (analysis["width"], analysis["height"]) == (320, 200)
    assert analysis["cell_width"] == 8 and analysis["cell_height"] == 8
    assert 0 <= analysis["background_index"] <= 15 and isinstance(analysis["clashes"], list)
    assert decode_png(checked_png)[:3] == decode_png(work / "render-2x.png")[:3]
    invoke(["--render", "2x", "--multicolor-report", clash_report, "--multicolor-pixel-width", "1", source, checked_png])
    assert json.loads(clash_report.read_text())["cell_width"] == 4
    invoke(["--multicolor-report", clash_report, source], code=64)
    invoke(["--render", "2x", "--multicolor-pixel-width", "1", source], code=64)
    invoke(["--render", "2x", "--multicolor-report", clash_report, "--multicolor-pixel-width", "3", source], code=64)
    invoke(["--render", "2x", "--multicolor-report", source, source], code=64)
    invoke(["--render", "2x", "--multicolor-report", clash_report, source, clash_report], code=64)
    results.append({"case": "multicolor report, pixel layouts, unchanged render, invalid arguments", "passed": True})

    for pixel_width, width, cell_width, clash_x in [(1, 12, 4, 8), (2, 24, 8, 16)]:
        fixture = work / f"bitmap-{pixel_width}.png"
        cells = [[0, 1, 2, 3], [0, 4, 5, 6], [0, 1, 2, 3, 4]]
        indices = [values[(y * 4 + x) % len(values)]
                   for y in range(8) for values in cells for x in range(4) for _ in range(pixel_width)]
        write_indexed(fixture, width, 8, indices)
        result = invoke(["--render", "2x", "--multicolor-report", clash_report,
                         "--multicolor-pixel-width", str(pixel_width), fixture, checked_png])
        assert "multicolor: 1 clash cells, background 0" in result.stdout
        assert json.loads(clash_report.read_text()) == {
            "version": 1, "width": width, "height": 8, "cell_width": cell_width, "cell_height": 8,
            "background_index": 0, "background_candidates": [0],
            "clashes": [{"x": clash_x, "y": 0, "width": cell_width, "height": 8, "color_count": 5,
                         "excessive_colors": True, "missing_background": False, "split_pixels": False}],
        }
    results.append({"case": "bitmap analyzer CLI JSON and summary for both layouts", "passed": True})

    bitmap_report = work / "bitmap-facts.json"
    hires_fixture = work / "hires.png"
    # Native hires pixels may alternate every column; only the third color clashes.
    hires_indices = [color for y in range(8) for colors in ([0, 1], [0, 1, 2])
                     for color in (colors[(x + y) % len(colors)] for x in range(8))]
    write_indexed(hires_fixture, 16, 8, hires_indices)
    invoke(["--render", "2x", hires_fixture, checked_png])
    baseline = decode_png(checked_png)[:3]
    invoke(["--render", "2x", "--bitmap-report", bitmap_report, hires_fixture, checked_png])
    facts = json.loads(bitmap_report.read_text())
    assert facts["version"] == 1
    analysis = facts["analysis"]
    assert (analysis["width"], analysis["height"], analysis["layout"]) == (16, 8, "pairedPixels")
    assert analysis["region"] == {"x": 0, "y": 0, "width": 16, "height": 8}
    assert [cell["color_indices"] for cell in analysis["cells"]] == [[0, 1], [0, 1, 2]]
    assert all(cell["split_pixels"] and cell["is_complete"] for cell in analysis["cells"])
    assert [cell["x"] for cell in analysis["cells"] if len(cell["color_indices"]) > 2] == [8]
    assert decode_png(checked_png)[:3] == baseline
    invoke(["--render", "2x", "--bitmap-report", bitmap_report, "--bitmap-pixel-width", "1",
            hires_fixture, checked_png])
    logical = json.loads(bitmap_report.read_text())["analysis"]
    assert logical["layout"] == "logicalPixels" and len(logical["cells"]) == 4
    assert all(not cell["split_pixels"] for cell in logical["cells"])
    invoke(["--bitmap-report", bitmap_report, hires_fixture], code=64)
    invoke(["--render", "2x", "--bitmap-pixel-width", "2", hires_fixture], code=64)
    invoke(["--render", "2x", "--bitmap-report", bitmap_report, "--bitmap-pixel-width", "3", hires_fixture], code=64)
    invoke(["--render", "2x", "--bitmap-report", hires_fixture, hires_fixture], code=64)
    invoke(["--render", "2x", "--bitmap-report", bitmap_report, hires_fixture, bitmap_report], code=64)
    invoke(["--render", "2x", "--bitmap-report", bitmap_report, "--multicolor-report", clash_report, hires_fixture], code=64)
    invoke(["--render", "2x", "--bitmap-report"], code=64)
    results.append({"case": "bitmap facts, hires colors independent of pairing, layouts, unchanged render, invalid arguments", "passed": True})

    palette_path = work / "palette.png"
    invoke(["--palette", palette_path])
    width, height, rgba, _ = decode_png(palette_path)
    assert (width, height) == (256, 20)
    assert bytes(channel for index in range(16) for channel in rgba[index * 16 * 4:index * 16 * 4 + 3]) == COLODORE_PALETTE
    if reference:
        reference_palette = work / "reference-palette.png"
        invoke(["--palette", reference_palette], binary=reference)
        assert decode_png(reference_palette)[:3] == (width, height, rgba)
    results.append({"case": "palette", "passed": True, "referenceMatch": reference is not None})

    # VICE's palette at its defaults is the canonical palette; a configuration and model change it.
    vice_palette_path = work / "vice-palette.png"
    invoke(["--palette", vice_palette_path, "--renderer", "vice"])
    width, height, rgba, _ = decode_png(vice_palette_path)
    assert (width, height) == (256, 20)
    assert bytes(channel for index in range(16) for channel in rgba[index * 16 * 4:index * 16 * 4 + 3]) == PALETTE
    vice_config = work / "vice-palette.json"
    vice_settings = json.loads(invoke(["config", "--renderer", "vice"]).stdout)
    vice_settings["brightness"] = 1500
    vice_config.write_text(json.dumps(vice_settings))
    bright_palette_path = work / "vice-palette-bright.png"
    invoke(["--palette", bright_palette_path, "--renderer", "vice", "--config", vice_config, "--vicii-model", "6569r1"])
    bright = decode_png(bright_palette_path)[2]
    assert bright != rgba and bright[0:3] != bytes(3)
    for arguments in (["--renderer", "vice", "--brightness", "60"], ["--vicii-model", "8565"],
                      ["--config", vice_config], ["--renderer", "vice", "--vicii-model", "6569x"],
                      ["--renderer", "vice", "--vicii-first-revision", "--vicii-model", "8565"]):
        invoke(["--palette", work / "rejected-palette.png", *arguments], code=64)
    results.append({"case": "VICE palette, configuration and model, rejected Colodore options", "passed": True})

    transparent = work / "transparent-input.png"
    write_rgba(transparent, [(129, 51, 56, 255), (46, 44, 155, 0), (255, 255, 255, 255)])
    indexed = work / "transparent-indexed.png"
    invoke([transparent, indexed])
    _, _, _, chunks = decode_png(indexed)
    assert chunks[b"IHDR"][8:10] == bytes([8, 3])
    assert chunks[b"PLTE"][:48] == PALETTE and chunks[b"tRNS"] == bytes([255] * 16 + [0])
    assert "transparency" in invoke(["--render", "3x", transparent, work / "rejected.png"], code=1).stderr
    results.append({"case": "binary transparency export and render rejection", "passed": True})

    partial = work / "partial-input.png"
    write_rgba(partial, [(129, 51, 56, 128)])
    invoke([partial, work / "partial-indexed.png"], code=1)
    many = work / "many-colors.png"
    write_rgba(many, [(index, index * 3, index * 7, 255) for index in range(17)])
    invoke([many, work / "many-indexed.png"], code=1)
    results.extend([{"case": "partial-alpha rejection", "passed": True}, {"case": "over-sixteen-color rejection", "passed": True}])

    for name, change in [("version", {"version": 2}), ("unknown-key", {"gamma": 2.2}),
                         ("out-of-range", {"brightness": 101}), ("delay-value", {"delay_type": "unknown"})]:
        invalid = work / f"invalid-{name}.json"
        invalid.write_text(json.dumps({**defaults, **change}))
        invoke(["--render", "3x", "--config", invalid, source, work / "rejected.png"], code=1)
        results.append({"case": f"invalid configuration: {name}", "passed": True})
    invoke(["--config", config_path, source], code=64)
    invoke(["--render", "2x", "--brightness", "nan", source], code=64)
    results.extend([{"case": "config requires rendering", "passed": True}, {"case": "non-finite CLI value rejection", "passed": True}])
    fixture = root / "Tests/C64DisplayKitTests/Resources/PaletteMappings/129117.png"
    image_case(f"import-{fixture.stem}", [fixture], (320, 200), indexed=True)

    report = {"casesPassed": len(results), "referenceCompared": reference is not None,
              "uiPathsExecuted": False, "results": results}
    (work / "verification.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"CLI verification passed: {len(results)} cases; report: {work / 'verification.json'}")


if __name__ == "__main__":
    main()
