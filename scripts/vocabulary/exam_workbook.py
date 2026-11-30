"""Read the headword column from the supplied Excel workbooks."""

from io import BytesIO
from struct import unpack_from
from xml.etree import ElementTree
from zipfile import ZipFile


OLE_MAGIC = bytes.fromhex("d0cf11e0a1b11ae1")
END_OF_CHAIN = 0xFFFFFFFA
SHEET_NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
DOC_RELS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def uint16(payload, offset=0):
    return unpack_from("<H", payload, offset)[0]


def uint32(payload, offset=0):
    return unpack_from("<I", payload, offset)[0]


def workbook_stream(payload):
    sector_size = 1 << uint16(payload, 30)
    if sector_size != 512 or uint32(payload, 72):
        raise ValueError("Unsupported legacy Excel compound file layout")

    def sector(index):
        start = (index + 1) * sector_size
        end = start + sector_size
        if end > len(payload):
            raise ValueError("Invalid Excel compound file sector")
        return payload[start:end]

    fat = [value for index in unpack_from("<109I", payload, 76)
           if index < END_OF_CHAIN for value in unpack_from("<128I", sector(index))]

    def chain(index):
        seen = set()
        while index < END_OF_CHAIN:
            if index in seen or index >= len(fat):
                raise ValueError("Invalid Excel compound file chain")
            seen.add(index)
            yield sector(index)
            index = fat[index]

    directory = b"".join(chain(uint32(payload, 48)))
    for offset in range(0, len(directory), 128):
        entry = directory[offset:offset + 128]
        name_size = uint16(entry, 64)
        name = entry[:max(0, name_size - 2)].decode("utf-16-le")
        if entry[66] == 2 and name in ("Workbook", "Book"):
            size = uint32(entry, 120)
            if size < uint32(payload, 56):
                raise ValueError("Unsupported legacy Excel mini stream")
            data = b"".join(chain(uint32(entry, 116)))
            if len(data) < size:
                raise ValueError("Truncated Excel workbook stream")
            return data[:size]
    raise ValueError("Missing legacy Excel workbook stream")


def biff_records(stream, offset=0):
    while offset + 4 <= len(stream):
        code, length = unpack_from("<HH", stream, offset)
        start = offset + 4
        offset = start + length
        if offset > len(stream):
            break
        yield code, stream[start:offset]
        if code == 0x000A:  # EOF
            return
    raise ValueError("Truncated Excel BIFF substream")


def shared_biff_strings(records):
    index = next(i for i, (code, _) in enumerate(records) if code == 0x00FC)
    first = records[index][1]
    chunks = [first[8:]]
    for code, data in records[index + 1:]:
        if code != 0x003C:  # CONTINUE
            break
        chunks.append(data)

    chunk_index = offset = 0

    def read(length):
        nonlocal chunk_index, offset
        result = bytearray()
        while length:
            if offset == len(chunks[chunk_index]):
                chunk_index += 1
                offset = 0
            chunk = chunks[chunk_index]
            size = min(length, len(chunk) - offset)
            result.extend(chunk[offset:offset + size])
            offset += size
            length -= size
        return result

    for _ in range(uint32(first, 4)):
        remaining, flags = unpack_from("<HB", read(3))
        rich_runs = uint16(read(2)) if flags & 8 else 0
        extra_size = uint32(read(4)) if flags & 4 else 0
        width = 2 if flags & 1 else 1
        characters = bytearray()
        while remaining:
            if offset == len(chunks[chunk_index]):
                # Only a continuation inside the characters starts with this encoding byte.
                width = 2 if read(1)[0] & 1 else 1
            count = min(remaining, (len(chunks[chunk_index]) - offset) // width)
            if not count:
                raise ValueError("Incomplete character in Excel shared strings")
            fragment = read(count * width)
            characters.extend(fragment if width == 2 else fragment.decode("latin1").encode("utf-16-le"))
            remaining -= count
        yield characters.decode("utf-16-le")
        read(rich_runs * 4 + extra_size)


def legacy_column(payload, sheet, column):
    stream = workbook_stream(payload)
    records = list(biff_records(stream))
    strings = list(shared_biff_strings(records))
    for code, data in records:
        if code == 0x0085 and data[5] == 0:  # BOUNDSHEET, worksheet
            width = 2 if data[7] & 1 else 1
            name = data[8:8 + width * data[6]].decode("utf-16-le" if width == 2 else "latin1")
            if name == sheet:
                break
    else:
        raise ValueError(f"Missing Excel worksheet {sheet!r}")

    rows = {}
    for code, cell in biff_records(stream, uint32(data)):
        if code not in (0x00FD, 0x0205, 0x0006, 0x0203, 0x027E) or uint16(cell, 2) != column:
            continue
        row = uint16(cell) + 1
        if code == 0x00FD:  # LABELSST
            rows[row] = strings[uint32(cell, 6)]
        elif code == 0x0205 and cell[7] == 0:  # BOOLERR, boolean
            rows[row] = bool(cell[6])
        elif code == 0x0006:  # FORMULA, never evaluate
            rows[row] = "<formula>"
        else:
            rows[row] = "<non-text>"
    return rows


def xml_column(payload, sheet, column):
    with ZipFile(BytesIO(payload)) as archive:
        workbook = ElementTree.fromstring(archive.read("xl/workbook.xml"))
        sheets = workbook.find(SHEET_NS + "sheets")
        relation = next((item.attrib[DOC_RELS + "id"] for item in sheets
                         if item.attrib["name"] == sheet), None)
        if relation is None:
            raise ValueError(f"Missing Excel worksheet {sheet!r}")
        relations = ElementTree.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
        target = next(item.attrib["Target"] for item in relations if item.attrib["Id"] == relation)
        sheet_path = target.lstrip("/") if target.startswith("/") else "xl/" + target
        worksheet = ElementTree.fromstring(archive.read(sheet_path))
        shared_path = "xl/sharedStrings.xml"

        def shared_text(item):
            return "".join(text.text or "" for text in item.iter(SHEET_NS + "t"))

        strings = ([shared_text(item) for item in ElementTree.fromstring(archive.read(shared_path))]
                   if shared_path in archive.namelist() else [])

    rows = {}
    column_letter = chr(ord("A") + column)
    for cell in worksheet.iter(SHEET_NS + "c"):
        address = cell.attrib["r"]
        if address[0] != column_letter or not address[1:].isdigit():
            continue
        row = int(address[1:])
        value = cell.findtext(SHEET_NS + "v")
        data_type = cell.attrib.get("t")
        if cell.find(SHEET_NS + "f") is not None:
            rows[row] = "<formula>"
        elif data_type == "s":
            rows[row] = strings[int(value)]
        elif data_type == "inlineStr":
            rows[row] = shared_text(cell)
        elif data_type == "b":
            rows[row] = value == "1"
        elif value is not None:
            rows[row] = "<non-text>"
    return rows


def read_column(payload, sheet, column):
    if payload.startswith(OLE_MAGIC):
        return legacy_column(payload, sheet, column)
    if payload.startswith(b"PK\x03\x04"):
        return xml_column(payload, sheet, column)
    raise ValueError("Expected an Excel .xls or .xlsx file")
