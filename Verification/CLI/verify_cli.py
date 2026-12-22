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

PALETTE = bytes.fromhex(
    "000000 ffffff af3c58 7ef3d6 aa40f5 62d532 2c3dec ffff46 "
    "b7631e 775300 ee7b95 626262 949494 b7ff86 7385ff cdcdcd"
)

DEFAULTS = {
    "version": 1, "brightness": 1000, "contrast": 1250, "saturation": 1250, "tint": 1000, "gamma": 1000,
    "blur": 500, "scanline_shade": 750, "odd_line_phase": 1250, "odd_line_offset": 750,
    "delay_line": "full", "vicii_model": "8565",
}


def write_rgba(path, pixels, width=None, srgb=False):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    width = width if width is not None else len(pixels)
    header = struct.pack(">IIBBBBB", width, len(pixels) // width, 8, 6, 0, 0, 0)
    raw = b"".join(b"\0" + bytes(value for pixel in pixels[y:y + width] for value in pixel)
                   for y in range(0, len(pixels), width))
    profile = chunk(b"sRGB", b"\0") if srgb else b""
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + profile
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


def decode_pam(path):
    data = path.read_bytes()
    end = data.index(b"\nENDHDR\n") + len(b"\nENDHDR\n")
    lines = data[:end].decode("ascii").split("\n")
    assert lines[0] == "P7" and lines[-2:] == ["ENDHDR", ""], path
    fields = dict(line.split(" ", 1) for line in lines[1:-2])
    assert list(fields) == ["WIDTH", "HEIGHT", "DEPTH", "MAXVAL", "TUPLTYPE"] and fields["MAXVAL"] == "255", path
    width, height, depth = (int(fields[key]) for key in ("WIDTH", "HEIGHT", "DEPTH"))
    samples = data[end:]
    assert len(samples) == width * height * depth, path
    return width, height, depth, fields["TUPLTYPE"], samples


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("executable", type=Path)
    parser.add_argument("--reference-executable", type=Path)
    parser.add_argument("--output-directory", type=Path)
    options = parser.parse_args()
    executable = options.executable.resolve()
    reference = options.reference_executable.resolve() if options.reference_executable else None
    root = Path(__file__).resolve().parents[2]
    work = options.output_directory.resolve() if options.output_directory else Path(tempfile.mkdtemp(prefix="crtdisplaykit-cli-"))
    work.mkdir(parents=True, exist_ok=True)
    source = root / "Tests/CRTDisplayKitTests/Resources/VICE/TestImages/strikeforce-320x200.png"
    results = []

    def invoke(arguments, code=0, binary=executable):
        result = subprocess.run([str(binary), *map(str, arguments)], cwd=work, capture_output=True, text=True)
        assert result.returncode == code, (arguments, result.returncode, result.stderr)
        return result

    defaults = json.loads(invoke(["config"]).stdout)
    assert defaults == DEFAULTS
    if reference:
        assert defaults == json.loads(invoke(["config"], binary=reference).stdout)
    help_text = invoke(["--help"]).stdout
    assert all(option in help_text for option in ("--render", "--renderer", "crt-geom-deluxe", "--curvature", "--no-curvature",
                                                  "--kind c64|rgb", "--pixel-aspect", "--full-color", "--crt-geom-deluxe-brightness",
                                                  "--crt-geom-deluxe-contrast", "--crt-geom-deluxe-saturation"))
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
    image_case("render-2x", ["--render", "2x", source], (600, 400))
    image_case("render-3x", ["--render", "3x", source], (900, 600))
    image_case("square-2x", ["--render", "2x", "--square-pixels", source], (640, 400))
    image_case("square-3x", ["--render", "3x", "--square-pixels", source], (960, 600))
    configured = image_case("configured", ["--render", "3x", "--config", config_path, source], (900, 600))
    assert configured[:3] == decode_png(work / "render-3x.png")[:3]
    adjusted_path = work / "adjusted.json"
    adjusted_path.write_text(json.dumps({**defaults, "brightness": 1100, "saturation": 900, "delay_line": "u-only"}))
    adjusted = image_case("adjusted", ["--render", "3x", "--config", adjusted_path, source], (900, 600))
    assert adjusted[2] != configured[2]
    model = image_case("model-override", ["--render", "3x", "--config", config_path, "--vicii-model", "6569r1", source], (900, 600))
    configured_model = work / "model-configured.json"
    configured_model.write_text(json.dumps({**defaults, "vicii_model": "6569r1"}))
    assert model[:3] == image_case("model-configured", ["--render", "3x", "--config", configured_model, source], (900, 600))[:3]
    assert model[2] != configured[2]

    # The display palette at VICE's defaults is the canonical palette; a configuration and model change it.
    palette_path = work / "palette.png"
    invoke(["--palette", palette_path])
    width, height, rgba, _ = decode_png(palette_path)
    assert (width, height) == (256, 20)
    assert bytes(channel for index in range(16) for channel in rgba[index * 16 * 4:index * 16 * 4 + 3]) == PALETTE
    if reference:
        reference_palette = work / "reference-palette.png"
        invoke(["--palette", reference_palette], binary=reference)
        assert decode_png(reference_palette)[:3] == (width, height, rgba)
    bright_config = work / "palette-bright.json"
    bright_config.write_text(json.dumps({**defaults, "brightness": 1500}))
    bright_palette_path = work / "palette-bright.png"
    invoke(["--palette", bright_palette_path, "--config", bright_config, "--vicii-model", "6569r1"])
    bright = decode_png(bright_palette_path)[2]
    assert bright != rgba and bright[0:3] != bytes(3)
    for arguments in (["--brightness", "60"], ["--renderer", "vice"], ["--vicii-model", "6569x"], ["--config"]):
        invoke(["--palette", work / "rejected-palette.png", *arguments], code=64)
    results.append({"case": "palette, configuration and model, rejected options", "passed": True, "referenceMatch": reference is not None})

    # A .pam output holds the PNG's pixels uncompressed: RGBA for renders and palettes, canonical indices for export.
    def pam_case(name, arguments, png):
        output = work / f"{name}.pam"
        invoke([*arguments, output])
        decoded = decode_pam(output)
        if reference:
            other = work / f"reference-{name}.pam"
            invoke([*arguments, other], binary=reference)
            assert other.read_bytes() == output.read_bytes(), name
        width, height, rgba, _ = decode_png(png)
        assert decoded[:2] == (width, height), name
        return decoded, rgba

    for name, arguments in (("render-3x", ["--render", "3x", source]), ("square-2x", ["--render", "2x", "--square-pixels", source]),
                            ("palette", ["--palette"])):
        (_, _, depth, kind, samples), rgba = pam_case(name, arguments, work / f"{name}.png")
        assert (depth, kind) == (4, "RGB_ALPHA") and samples == rgba, name
    (_, _, depth, kind, samples), rgba = pam_case("indexed", [source], work / "indexed.png")
    assert (depth, kind) == (1, "GRAYSCALE") and max(samples) < 16
    assert bytes(value for index in samples for value in PALETTE[index * 3:index * 3 + 3] + b"\xff") == rgba
    occupied = work / "occupied.pam"
    occupied.mkdir(exist_ok=True)
    assert "could not write PAM" in invoke(["--render", "2x", source, occupied], code=1).stderr
    results.append({"case": "PAM renders, palette, and indexed export", "passed": True, "referenceMatch": reference is not None})

    transparent = work / "transparent-input.png"
    write_rgba(transparent, [(129, 51, 56, 255), (46, 44, 155, 0), (255, 255, 255, 255)])
    indexed = work / "transparent-indexed.png"
    invoke([transparent, indexed])
    _, _, _, chunks = decode_png(indexed)
    assert chunks[b"IHDR"][8:10] == bytes([8, 3])
    assert chunks[b"PLTE"][:48] == PALETTE and chunks[b"tRNS"] == bytes([255] * 16 + [0])
    invoke([transparent, work / "transparent-indexed.pam"])
    width, height, depth, _, samples = decode_pam(work / "transparent-indexed.pam")
    assert (width, height, depth) == (3, 1, 1) and samples[1] == 16 and max(samples[0], samples[2]) < 16
    assert "transparency" in invoke(["--render", "3x", transparent, work / "rejected.png"], code=1).stderr
    results.append({"case": "binary transparency export and render rejection", "passed": True})

    partial = work / "partial-input.png"
    write_rgba(partial, [(129, 51, 56, 128)])
    invoke([partial, work / "partial-indexed.png"], code=1)
    many = work / "many-colors.png"
    write_rgba(many, [(index, index * 3, index * 7, 255) for index in range(17)])
    invoke([many, work / "many-indexed.png"], code=1)
    results.extend([{"case": "partial-alpha rejection", "passed": True}, {"case": "over-sixteen-color rejection", "passed": True}])

    # CRT-Geom Deluxe draws a C64 picture's canonical colors in VICE's window sizes.
    vice_3x = decode_png(work / "render-3x.png")[2]
    for scale, size in ((2, (600, 400)), (3, (900, 600))):
        invoke(["--render", f"{scale}x", "--renderer", "crt-geom-deluxe", source])
        width, height, rgba, _ = decode_png(work / f"{source.stem}-crt-geom-deluxe-{scale}x.png")
        assert (width, height) == size and set(rgba[3::4]) == {255}
        assert rgba[:4] == bytes([0, 0, 0, 255]) and any(rgba[0::4])
        if scale == 3:
            assert rgba != vice_3x
            flat = rgba
    invoke(["--render", "3x", "--renderer=crt-geom-deluxe", "--square-pixels", source, work / "deluxe-square.png"])
    assert decode_png(work / "deluxe-square.png")[:2] == (960, 600)
    # The tube is flat by default; --no-curvature says so, and --curvature curves it.
    invoke(["--render", "3x", "--no-curvature", source, work / "deluxe-no-curvature.png"])
    assert decode_png(work / "deluxe-no-curvature.png")[2] == flat
    invoke(["--render", "3x", "--curvature", source])
    width, height, curved, _ = decode_png(work / f"{source.stem}-crt-geom-deluxe-curved-3x.png")
    assert (width, height) == (900, 600) and curved != flat and set(curved[3::4]) == {255}
    assert "transparency" in invoke(["--render", "3x", "--renderer", "crt-geom-deluxe", transparent,
                                     work / "rejected.png"], code=1).stderr
    results.append({"case": "CRT-Geom Deluxe on a C64 picture: sizes, square pixels, flat by default, curved, transparency", "passed": True})

    # Halation spills past a bright stripe on the flat tube.
    glow_input = work / "geom-glow.png"
    row = [(255, 255, 255, 255) if 150 <= x < 160 else (0, 0, 0, 255) for x in range(320)]
    write_rgba(glow_input, row * 32, width=320)
    invoke(["--render", "2x", "--no-curvature", "--square-pixels", glow_input])
    width, height, deluxe, _ = decode_png(work / "geom-glow-crt-geom-deluxe-2x.png")
    assert (width, height) == (640, 64) and set(deluxe[3::4]) == {255}
    glow_pixel = ((height // 2) * width + 325) * 4
    far_pixel = ((height // 2) * width + 350) * 4
    assert deluxe[far_pixel] == 0 < deluxe[glow_pixel]
    results.append({"case": "CRT-Geom Deluxe renders halation beyond the source edge", "passed": True})

    # A picture C64 import refuses renders its own colors, through CRT-Geom Deluxe unless told otherwise.
    for scale, size in ((2, (34, 2)), (3, (51, 3))):
        invoke(["--render", f"{scale}x", many])
        width, height, rgba, chunks = decode_png(work / f"many-colors-crt-geom-deluxe-{scale}x.png")
        assert (width, height) == size and set(rgba[3::4]) == {255} and any(rgba[0::4])
        assert b"iCCP" in chunks or b"sRGB" in chunks
    deluxe_many = decode_png(work / "many-colors-crt-geom-deluxe-3x.png")[2]
    invoke(["--render", "3x", "--renderer", "crt-geom-deluxe", many, work / "many-deluxe.png"])
    assert decode_png(work / "many-deluxe.png")[2] == deluxe_many
    invoke(["--render", "3x", "--renderer", "vice", many])
    vice_many = decode_png(work / "many-colors-vice-3x.png")[2]
    assert vice_many != deluxe_many
    # The VIC-II model chooses the sixteen measured colors, which a full-color picture does not use.
    invoke(["--render", "3x", "--vicii-model", "6569r1", many, work / "many-6569r1.png"])
    assert decode_png(work / "many-6569r1.png")[2] == vice_many
    invoke(["--render", "3x", "--config", config_path, many, work / "many-config.png"])
    assert decode_png(work / "many-config.png")[2] == vice_many
    geom_input = work / "geom-gray.png"
    # One partially transparent corner pixel makes the gray picture full-color input.
    write_rgba(geom_input, [(160, 160, 160, 254)] + [(160, 160, 160, 255)] * (24 * 19 - 1), width=24, srgb=True)
    for scale in (2, 3):
        invoke(["--render", f"{scale}x", "--renderer", "crt-geom-deluxe", "--curvature", geom_input])
        width, height, rgba, chunks = decode_png(work / f"geom-gray-crt-geom-deluxe-curved-{scale}x.png")
        assert (width, height) == (24 * scale, 19 * scale) and set(rgba[3::4]) == {255}
        assert b"iCCP" in chunks or b"sRGB" in chunks
        center = ((height // 2) * width + width // 2) * 4
        red, green, blue = rgba[center:center + 3]
        next_red, next_green, next_blue = rgba[center + 4:center + 7]
        # The aperture mask alternates magenta and green output columns.
        assert 0 < green < red == blue and 0 < next_red == next_blue < next_green
        # The curved tube's rounded corners are black.
        assert rgba[:3] == bytes(3)
    invoke(["--render", "3x", geom_input])
    flat_width, flat_height, flat, _ = decode_png(work / "geom-gray-crt-geom-deluxe-3x.png")
    assert (flat_width, flat_height) == (width, height) and flat != rgba
    # Equal input, scanline phase, and mask phase at two points along the flat top edge.
    left = (width // 6) * 4
    middle = (width // 2) * 4
    assert flat[left:left + 4] == flat[middle:middle + 4] and flat[left] > 0
    # VICE keeps the gray picture gray: its picture rows are one gray, its scanlines a darker one.
    invoke(["--render", "2x", "--renderer", "vice", geom_input])
    width, height, rgba, _ = decode_png(work / "geom-gray-vice-2x.png")
    assert (width, height) == (48, 38)
    row = 20 * width * 4
    picture = rgba[row + 24 * 4:row + 24 * 4 + 3]
    scanline = rgba[row + width * 4 + 24 * 4:row + width * 4 + 24 * 4 + 3]
    assert len(set(picture)) == 1 and len(set(scanline)) == 1 and 0 < scanline[0] < picture[0]
    partial_output = work / "partial-rgb-output.png"
    invoke(["--render", "2x", partial, partial_output])
    _, _, rgba, _ = decode_png(partial_output)
    assert set(rgba[3::4]) == {255} and any(rgba[0::4])
    results.append({"case": "full-color input renders through CRT-Geom Deluxe by default and through VICE on request", "passed": True})

    # A picture in its own colors keeps its pixel aspect at 2x and 3x, through either renderer: the width is the
    # frame's times the aspect, rounded up. C64 art keeps the C64's aspect and rejects the option.
    for renderer in ("vice", "crt-geom-deluxe"):
        for aspect, sizes in (("snes", ((39, 2), (59, 3))), ("neo-geo", ((35, 2), (53, 3))), ("c64", ((32, 2), (48, 3))),
                              ("0.5", ((17, 2), (26, 3))), ("square", ((34, 2), (51, 3)))):
            for scale, size in zip((2, 3), sizes):
                output = work / f"many-{renderer}-{aspect}-{scale}x.png"
                printed = invoke(["--render", f"{scale}x", "--renderer", renderer, "--pixel-aspect", aspect, many,
                                  output]).stdout
                assert decode_png(output)[:2] == size, (renderer, aspect, scale, decode_png(output)[:2])
                assert "pixel aspect" in printed
        invoke(["--render", "3x", "--renderer", renderer, "--pixel-aspect=snes", "--square-pixels", many,
                work / "many-aspect-square.png"])
        assert decode_png(work / "many-aspect-square.png")[:2] == (51, 3)
    for arguments in (["--pixel-aspect", "5"], ["--pixel-aspect", "0"], ["--pixel-aspect", "amiga"], ["--pixel-aspect"]):
        invoke(["--render", "2x", *arguments, many, work / "rejected.png"], code=64)
    invoke(["--pixel-aspect", "snes", many, work / "rejected.png"], code=64)
    assert "C64's PAL aspect" in invoke(["--render", "2x", "--pixel-aspect", "snes", source, work / "rejected.png"],
                                        code=1).stderr
    results.append({"case": "pixel aspect of full-color pictures, rejected for C64 art", "passed": True})

    # Sixteen colors that are not C64 colors render as they are; four grays are C64 colors and render as C64 art.
    ega_colors = [(0, 0, 0), (0, 0, 170), (0, 170, 0), (0, 170, 170), (170, 0, 0), (170, 0, 170), (170, 85, 0),
                  (170, 170, 170), (85, 85, 85), (85, 85, 255), (85, 255, 85), (85, 255, 255), (255, 85, 85),
                  (255, 85, 255), (255, 255, 85), (255, 255, 255)]
    ega = work / "ega.png"
    write_rgba(ega, [(*color, 255) for color in ega_colors] * 2, width=16)
    printed = invoke(["--render", "2x", ega]).stdout
    assert "full color (not C64 colors" in printed
    assert decode_png(work / "ega-crt-geom-deluxe-2x.png")[:2] == (32, 4)
    invoke([ega, work / "ega-indexed.png"])
    assert decode_png(work / "ega-indexed.png")[3][b"PLTE"][:48] == PALETTE
    grays = work / "grays.png"
    write_rgba(grays, [(level, level, level, 255) for level in (0, 85, 170, 255)] * 8, width=16)
    printed = invoke(["--render", "2x", grays]).stdout
    assert "indexed C64 pixels" in printed and "full color" not in printed
    assert decode_png(work / "grays-vice-2x.png")[:2] == (30, 4)
    # --full-color skips the decision: the grays render in their own colors, with square pixels or a pixel aspect.
    printed = invoke(["--render", "2x", "--full-color", grays]).stdout
    assert "full color (--full-color)" in printed and "indexed C64 pixels" not in printed
    assert decode_png(work / "grays-crt-geom-deluxe-2x.png")[:2] == (32, 4)
    invoke(["--render", "2x", "--full-color", "--pixel-aspect", "0.5", source, work / "source-full-color.png"])
    assert decode_png(work / "source-full-color.png")[:2] == (320, 400)
    invoke(["--full-color", grays, work / "rejected.png"], code=64)
    results.append({"case": "sixteen non-C64 colors render as full color; grays render as C64 art unless --full-color",
                    "passed": True})

    # --kind names what a picture is, whatever its colors: C64 art maps to indices, and RGB is --full-color.
    printed = invoke(["--render", "2x", "--kind", "c64", ega]).stdout
    assert "import: mapped automatically" in printed and "indexed C64 pixels" in printed and "VICE, VIC-II" in printed
    assert decode_png(work / "ega-vice-2x.png")[:2] == (30, 4)
    invoke(["--render", "2x", "--kind", "c64", work / "ega-indexed.png", work / "ega-indexed-vice.png"])
    assert decode_png(work / "ega-indexed-vice.png")[2] == decode_png(work / "ega-vice-2x.png")[2]
    printed = invoke(["--render", "2x", "--kind=RGB", "--pixel-aspect", "0.5", source, work / "source-rgb.png"]).stdout
    assert "full color (--kind rgb)" in printed
    assert decode_png(work / "source-rgb.png")[2] == decode_png(work / "source-full-color.png")[2]
    invoke(["--render", "2x", "--kind", "rgb", "--full-color", grays, work / "grays-both.png"])
    assert decode_png(work / "grays-both.png")[2] == decode_png(work / "grays-crt-geom-deluxe-2x.png")[2]
    for refused in (many, partial):
        invoke(["--render", "2x", "--kind", "c64", refused, work / "rejected.png"], code=1)
    assert "--kind rgb" in invoke(["--render", "2x", "--kind", "c64", "--pixel-aspect", "snes", ega,
                                   work / "rejected.png"], code=1).stderr
    for arguments in (["--kind", "nes"], ["--kind"], ["--kind", "c64", "--full-color"]):
        invoke(["--render", "2x", *arguments, grays, work / "rejected.png"], code=64)
    invoke(["--kind", "c64", grays, work / "rejected.png"], code=64)
    results.append({"case": "a named kind renders any mappable picture as C64 art and any picture in its own colors",
                    "passed": True})

    # MAME's color sliders choose CRT-Geom Deluxe and change its colors; at 1 they change nothing.
    plain = decode_png(work / "many-colors-crt-geom-deluxe-3x.png")[2]
    printed = invoke(["--render", "3x", "--crt-geom-deluxe-brightness", "1.2", "--crt-geom-deluxe-contrast=0.8",
                      "--crt-geom-deluxe-saturation", "0", many, work / "many-colors-adjusted.png"]).stdout
    assert "colors: brightness 1.20, contrast 0.80, saturation 0.00" in printed
    adjusted = decode_png(work / "many-colors-adjusted.png")[2]
    assert adjusted != plain and set(adjusted[3::4]) == {255}
    printed = invoke(["--render", "3x", "--crt-geom-deluxe-brightness", "1", "--crt-geom-deluxe-contrast", "1",
                      "--crt-geom-deluxe-saturation", "1", many, work / "many-colors-unadjusted.png"]).stdout
    assert "colors:" not in printed and decode_png(work / "many-colors-unadjusted.png")[2] == plain
    printed = invoke(["--render", "2x", "--crt-geom-deluxe-contrast", "1.5", source, work / "source-adjusted.png"]).stdout
    assert "CRT-Geom Deluxe" in printed and decode_png(work / "source-adjusted.png")[:2] == (600, 400)
    for arguments in (["--crt-geom-deluxe-brightness", "0.05"], ["--crt-geom-deluxe-contrast", "2.5"],
                      ["--crt-geom-deluxe-saturation", "-1"], ["--crt-geom-deluxe-saturation", "nan"],
                      ["--crt-geom-deluxe-brightness"], ["--renderer", "vice", "--crt-geom-deluxe-contrast", "1"],
                      ["--config", config_path, "--crt-geom-deluxe-saturation", "2"]):
        invoke(["--render", "2x", *arguments, source, work / "rejected.png"], code=64)
    invoke(["--crt-geom-deluxe-brightness", "1.2", source, work / "rejected.png"], code=64)
    results.append({"case": "CRT-Geom Deluxe color options: applied, neutral at 1, validated, CRT-Geom Deluxe only",
                    "passed": True})

    for arguments in (["--renderer", "crt-geom-deluxe", "--config", config_path],
                      ["--renderer", "crt-geom-deluxe", "--vicii-model", "8565"],
                      ["--renderer", "vice", "--no-curvature"], ["--config", config_path, "--no-curvature"],
                      ["--renderer", "vice", "--curvature"], ["--vicii-model", "8565", "--curvature"],
                      ["--renderer", "colodore"], ["--renderer"], ["--rgb"], ["--crt-geom-deluxe"]):
        invoke(["--render", "3x", *arguments, source, work / "rejected.png"], code=64)
    for arguments in (["--renderer", "vice"], ["--curvature"], ["--no-curvature"]):
        invoke([*arguments, source, work / "rejected.png"], code=64)
    results.append({"case": "renderer option combinations rejected", "passed": True})

    for name, change in [("version", {"version": 2}), ("unknown-key", {"hanover_bars": False}),
                         ("out-of-range", {"brightness": 2001}), ("delay-value", {"delay_line": "unknown"}),
                         ("model-value", {"vicii_model": "6567"})]:
        invalid = work / f"invalid-{name}.json"
        invalid.write_text(json.dumps({**defaults, **change}))
        invoke(["--render", "3x", "--config", invalid, source, work / "rejected.png"], code=1)
        results.append({"case": f"invalid configuration: {name}", "passed": True})
    invoke(["--config", config_path, source], code=64)
    invoke(["--vicii-model", "8565", source], code=64)
    for arguments in (["--brightness", "55"], ["--vicii-first-revision"], ["--vicii-model", "6569x"]):
        invoke(["--render", "2x", *arguments, source], code=64)
    invoke(["config", "--renderer", "vice"], code=64)
    invoke(["--preview", source], code=64)
    assert "--preview" not in help_text
    results.extend([{"case": "config requires rendering", "passed": True}, {"case": "rejected render options", "passed": True}])
    fixture = root / "Tests/CRTDisplayKitTests/Resources/PaletteMappings/129117.png"
    image_case(f"import-{fixture.stem}", [fixture], (320, 200), indexed=True)

    report = {"casesPassed": len(results), "referenceCompared": reference is not None,
              "uiPathsExecuted": False, "results": results}
    (work / "verification.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"CLI verification passed: {len(results)} cases; report: {work / 'verification.json'}")


if __name__ == "__main__":
    main()
