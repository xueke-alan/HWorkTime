"""Read the UTF-8 MDX and UTF-16 MDD files used by the local dictionary importer."""

from bisect import bisect_right
from collections import defaultdict
from functools import lru_cache
import struct
import zlib


# MDict 2 key-index decoding, as documented by writemdict/fileformat.md.
ORDERS = (
    tuple(range(16)), (7,4,13,1,10,6,15,3,12,0,9,5,2,14,11,8),
    (3,10,14,4,9,15,8,1,2,7,0,6,13,11,5,12), (1,9,11,10,0,8,12,4,13,3,7,15,14,5,6,2),
    (5,14,7,0,9,2,11,4,13,6,15,8,1,10,3,12), (6,11,3,7,0,13,5,10,14,15,8,12,4,9,1,2),
    (15,5,1,3,7,14,6,9,11,8,12,2,10,0,4,13), (8,6,4,1,3,11,15,0,5,12,2,13,9,7,10,14),
)
SHIFTS = (
    (11,14,15,12,5,8,7,9,11,13,14,15,6,7,9,8), (7,6,8,13,11,9,7,15,7,12,15,9,11,7,13,12),
    (11,13,6,7,14,9,13,15,14,8,13,6,5,12,7,5), (11,12,14,15,14,15,9,8,9,14,5,6,8,6,5,12),
    (8,9,9,11,13,15,15,5,7,7,8,11,14,14,12,6), (9,13,15,7,12,8,9,11,7,7,12,7,6,15,13,11),
    (9,7,15,11,8,6,6,14,12,13,5,14,13,13,7,5), (15,5,8,11,14,14,6,14,6,9,12,9,12,5,15,8),
)
CONSTANTS = (0,0x5a827999,0x6ed9eba1,0x8f1bbcdc,0x50a28be6,0x5c4dd124,0x6d703ef3,0)
MIX = (
    lambda x,y,z: x ^ y ^ z, lambda x,y,z: (x & y) | (~x & z),
    lambda x,y,z: (x | ~y) ^ z, lambda x,y,z: (x & z) | (y & ~z),
)
MASK = 0xffffffff


def index_digest(message):
    words = struct.unpack("<16I", message + b"\x80" + bytes(55-len(message)) + struct.pack("<Q",8*len(message)))
    initial = (0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476)

    def lane(start):
        a, b, c, d = initial
        for row in range(start, start+4):
            mix = MIX[row if row < 4 else 7-row]
            for index, shift in zip(ORDERS[row], SHIFTS[row]):
                value = (a + mix(b,c,d) + words[index] + CONSTANTS[row]) & MASK
                a, b, c, d = d, ((value << shift) | (value >> (32-shift))) & MASK, b, c
        return a, b, c, d

    a, b, c, d = lane(0)
    aa, bb, cc, dd = lane(4)
    h0, h1, h2, h3 = initial
    return struct.pack("<4I", *(x & MASK for x in (h1+c+dd,h2+d+aa,h3+a+bb,h0+b+cc)))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unpack_block(data, expected_size, encoded_index=False):
    kind, checksum, payload = data[:4], data[4:8], data[8:]
    if encoded_index:
        key = index_digest(checksum + struct.pack("<I", 0x3695))
        decoded = bytearray()
        previous = 0x36
        for i, value in enumerate(payload):
            decoded.append(((value >> 4) | ((value << 4) & 255)) ^ previous ^ (i & 255) ^ key[i % 16])
            previous = value
        payload = decoded
    if kind == b"\x02\0\0\0":
        payload = zlib.decompress(payload)
    else:
        require(kind == bytes(4), f"Unsupported MDict block type {kind!r}")
    require(len(payload) == expected_size and zlib.adler32(payload) == struct.unpack(">I", checksum)[0],
            "Invalid MDict block length or checksum")
    return payload


class MDict:
    def __init__(self, path):
        self.path = path
        self.file = path.open("rb")
        self.get_block = lru_cache(maxsize=64)(self.read_block)
        try:
            self.read_index()
        except Exception:
            self.close()
            raise

    def close(self):
        self.get_block.cache_clear()
        self.file.close()

    def read_index(self):
        f = self.file
        encoding = "utf-16-le" if self.path.suffix.lower() == ".mdd" else "utf-8"
        width = 2 if encoding == "utf-16-le" else 1
        terminator = bytes(width)
        header = f.read(struct.unpack(">I", f.read(4))[0])
        require(zlib.adler32(header) == struct.unpack("<I", f.read(4))[0], "Invalid MDict header checksum")
        header_text = header.decode("utf-16-le")
        require('RequiredEngineVersion="2.' in header_text and 'Encrypted="1"' not in header_text
                and 'Encrypted="3"' not in header_text, "Unsupported MDict header")
        meta = f.read(40)
        num_blocks, num_keys, metadata_raw, metadata_size, keys_size = struct.unpack(">5Q", meta)
        require(zlib.adler32(meta) == struct.unpack(">I", f.read(4))[0], "Invalid MDict key header checksum")
        metadata = unpack_block(f.read(metadata_size), metadata_raw, 'Encrypted="2"' in header_text)
        start = f.tell()
        self.keys = []
        self.lookup = defaultdict(list)
        position = 0
        for _ in range(num_blocks):
            count = struct.unpack_from(">Q", metadata, position)[0]
            position += 8
            for _ in range(2):
                length = struct.unpack_from(">H", metadata, position)[0]
                position += 2 + (length+1)*width
            size, raw_size = struct.unpack_from(">2Q", metadata, position)
            position += 16
            key_block = unpack_block(f.read(size), raw_size)
            cursor = 0
            for _ in range(count):
                offset = struct.unpack_from(">Q", key_block, cursor)[0]
                cursor += 8
                end = key_block.index(terminator, cursor)
                while (end-cursor) % width:
                    end = key_block.index(terminator, end+1)
                key = key_block[cursor:end].decode(encoding)
                self.lookup[key.casefold()].append(len(self.keys))
                self.keys.append((offset, key))
                cursor = end+width
            require(cursor == len(key_block), "Invalid MDict keys")
        require(len(self.keys) == num_keys and position == len(metadata) and f.tell()-start == keys_size,
                "Invalid MDict index size")
        blocks, count, index_size, records_size = struct.unpack(">4Q", f.read(32))
        require(num_keys == count and index_size == blocks*16, "Invalid MDict records header")
        record_index = f.read(index_size)
        start = f.tell()
        position = start
        self.starts = []
        self.blocks = []
        self.total = 0
        for size, raw_size in struct.iter_unpack(">2Q", record_index):
            self.starts.append(self.total)
            self.blocks.append((position, size, raw_size))
            position += size
            self.total += raw_size
        require(position == self.path.stat().st_size and position-start == records_size, "Invalid MDict file size")

    def read_block(self, index):
        offset, size, raw_size = self.blocks[index]
        self.file.seek(offset)
        return unpack_block(self.file.read(size), raw_size)

    def record(self, index):
        start = self.keys[index][0]
        end = self.keys[index+1][0] if index+1 < len(self.keys) else self.total
        block = bisect_right(self.starts, start)-1
        parts = []
        while start < end:
            raw = self.get_block(block)
            offset = self.starts[block]
            parts.append(raw[start-offset:end-offset])
            start = offset+len(raw)
            block += 1
        return b"".join(parts)

    def records(self, word):
        pending = list(self.lookup.get(word.casefold(), ()))
        seen = set()
        for index in pending:
            if index in seen:
                continue
            seen.add(index)
            raw = self.record(index).rstrip(b"\0").decode("utf-8")
            if raw.startswith("@@@LINK="):
                pending.extend(self.lookup.get(raw[8:].strip().casefold(), ()))
            elif raw:
                yield self.keys[index][1], raw
