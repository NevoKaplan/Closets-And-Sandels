"""Build public/game.swf from an original Swords and Sandals 2 SWF.

usage: python build.py ORIGINAL.swf FFDEC_CLI.jar [JAVA]

mod/multiplayer.as is compiled in a small blank SWF and the result is inserted as
one tag at the very start of the game. It has to go there: the game is obfuscated
with relative jumps that leave their own script and land elsewhere in the file, so
adding bytes anywhere in the middle silently corrupts scripts. At the start, all
of the original data moves together and every jump stays valid.
"""
import struct, subprocess, sys, tempfile, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MOD = ROOT / "mod" / "multiplayer.as"


def tag(code, data):
    if len(data) < 63:
        return struct.pack("<H", code << 6 | len(data)) + data
    return struct.pack("<HI", code << 6 | 63, len(data)) + data


def swf(version, body):
    return b"CWS" + bytes([version]) + struct.pack("<I", len(body) + 8) + zlib.compress(body, 9)


def load(path):
    d = Path(path).read_bytes()
    if d[:3] not in (b"CWS", b"FWS"):
        sys.exit(f"{path} is not a zlib or uncompressed SWF")
    return d[3], zlib.decompress(d[8:]) if d[:3] == b"CWS" else d[8:]


def header_len(b):
    return (5 + 4 * (b[0] >> 3) + 7) // 8 + 4


def tags(b, p):
    while p < len(b):
        start = p
        h = struct.unpack_from("<H", b, p)[0]
        p += 2
        n = h & 63
        if n == 63:
            n = struct.unpack_from("<I", b, p)[0]
            p += 4
        yield h >> 6, b[p:p + n], b[start:p + n]
        p += n
        if h >> 6 == 0:
            return


def compile_mod(ffdec, java):
    body = bytes([0x00]) + struct.pack("<HH", 30 * 256, 1)
    body += tag(69, struct.pack("<I", 0)) + tag(12, b"\0") + tag(1, b"") + tag(0, b"")
    with tempfile.TemporaryDirectory() as t:
        blank, out = Path(t) / "blank.swf", Path(t) / "out.swf"
        blank.write_bytes(swf(8, body))
        r = subprocess.run(
            [java, "-jar", ffdec, "-replace", str(blank), str(out), "\\frame_1\\DoAction", str(MOD)],
            capture_output=True, text=True, timeout=90)
        code = b""
        if out.exists():
            _, o = load(out)
            code = next((d for c, d, _ in tags(o, header_len(o)) if c == 12), b"")
    if r.returncode or len(code) < 100:
        sys.exit("compile failed:\n" + r.stdout + r.stderr)
    return code


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    version, b = load(sys.argv[1])
    code = compile_mod(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "java")
    p = header_len(b)
    kind, _, first = next(tags(b, p))
    if kind == 69:  # FileAttributes must stay the first tag
        p += len(first)
    dest = ROOT / "public" / "game.swf"
    dest.write_bytes(swf(version, b[:p] + tag(12, code) + b[p:]))
    print(f"wrote {dest} ({dest.stat().st_size} bytes, {len(code)} bytes of new script)")


if __name__ == "__main__":
    main()
