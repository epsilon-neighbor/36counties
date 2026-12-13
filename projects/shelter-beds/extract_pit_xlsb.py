"""
Extract Oregon CoC rows (2007-2024) from HUD's binary 2007-2024-PIT-Counts-by-CoC.xlsb
into a tidy long/wide CSV so data_prep.R can run cleanly with base readr/tidyverse.
"""
import csv
import os
import struct
import zipfile
import xml.etree.ElementTree as ET

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
XLSB_PATH = os.path.join(BASE_DIR, "raw", "2007-2024-PIT-Counts-by-CoC.xlsb")
OUT_CSV = os.path.join(BASE_DIR, "raw", "or_pit_by_coc_2007_2024.csv")


def iter_biff12_records(data: bytes):
    pos = 0
    n = len(data)
    while pos < n:
        b = data[pos]
        pos += 1
        rec_id = b & 0x7F
        if b & 0x80:
            b2 = data[pos]
            pos += 1
            rec_id |= (b2 & 0x7F) << 7
        rec_len = 0
        shift = 0
        for _ in range(4):
            b = data[pos]
            pos += 1
            rec_len |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
        payload = data[pos : pos + rec_len]
        pos += rec_len
        yield rec_id, payload


def read_xlwidestring(payload: bytes, offset: int):
    cch = struct.unpack_from("<I", payload, offset)[0]
    offset += 4
    s = payload[offset : offset + cch * 2].decode("utf-16le", errors="replace")
    return s, offset + cch * 2


def decode_rk(rk: int):
    is_div100 = bool(rk & 0x01)
    is_int = bool(rk & 0x02)
    if is_int:
        val = struct.unpack("<i", struct.pack("<I", rk))[0] >> 2
        return val / 100.0 if is_div100 else val
    raw = struct.pack("<Q", (rk & 0xFFFFFFFC) << 32)
    val = struct.unpack("<d", raw)[0]
    if is_div100:
        val = val / 100.0
    return int(val) if isinstance(val, float) and val.is_integer() else val


def read_xlsb_sheets(path):
    with zipfile.ZipFile(path, "r") as z:
        rels_xml = ET.fromstring(z.read("xl/_rels/workbook.bin.rels"))
        rid_to_target = {rel.attrib["Id"]: rel.attrib["Target"] for rel in rels_xml}
        sheets = {}
        for rec_id, payload in iter_biff12_records(z.read("xl/workbook.bin")):
            if rec_id == 0x9C:
                off = 8
                cch_rel = struct.unpack_from("<I", payload, off)[0]
                off += 4
                rel_id = "" if cch_rel == 0xFFFFFFFF else payload[off : off + cch_rel * 2].decode("utf-16le", errors="replace")
                if cch_rel != 0xFFFFFFFF:
                    off += cch_rel * 2
                name, _ = read_xlwidestring(payload, off)
                target = rid_to_target.get(rel_id, "").lstrip("/")
                if target and not target.startswith("xl/"):
                    target = "xl/" + target
                sheets[name] = target
        sst = []
        if "xl/sharedStrings.bin" in z.namelist():
            for rec_id, payload in iter_biff12_records(z.read("xl/sharedStrings.bin")):
                if rec_id == 0x13:
                    s, _ = read_xlwidestring(payload, 1)
                    sst.append(s)
    return sheets, sst


def read_xlsb_rows(path, target, sst):
    with zipfile.ZipFile(path, "r") as z:
        data = z.read(target)
    rows = []
    cur = None
    max_c = -1
    for rec_id, payload in iter_biff12_records(data):
        if rec_id == 0x00:
            if cur is not None:
                rows.append([cur.get(i) for i in range(max_c + 1)] if max_c >= 0 else [])
            cur = {}
            max_c = -1
        elif cur is not None:
            if rec_id == 0x02:
                col = struct.unpack_from("<I", payload, 0)[0]
                cur[col] = decode_rk(struct.unpack_from("<I", payload, 8)[0])
            elif rec_id in (0x05, 0x09):
                col = struct.unpack_from("<I", payload, 0)[0]
                v = struct.unpack_from("<d", payload, 8)[0]
                cur[col] = int(v) if v.is_integer() else v
            elif rec_id == 0x07:
                col = struct.unpack_from("<I", payload, 0)[0]
                cur[col] = sst[struct.unpack_from("<I", payload, 8)[0]]
            elif rec_id in (0x06, 0x08):
                col = struct.unpack_from("<I", payload, 0)[0]
                cur[col], _ = read_xlwidestring(payload, 8)
            elif rec_id in (0x04, 0x0A):
                col = struct.unpack_from("<I", payload, 0)[0]
                cur[col] = bool(payload[8])
            else:
                continue
            if col > max_c:
                max_c = col
    if cur is not None:
        rows.append([cur.get(i) for i in range(max_c + 1)] if max_c >= 0 else [])
    return rows


# Selected consistent columns to extract across 2007-2024
FIELDS = [
    "CoC Number",
    "CoC Name",
    "CoC Category",
    "Count Types",
    "Overall Homeless",
    "Sheltered ES Homeless",
    "Sheltered TH Homeless",
    "Sheltered SH Homeless",
    "Sheltered Total Homeless",
    "Unsheltered Homeless",
    "Overall Homeless Individuals",
    "Overall Homeless People in Families",
    "Overall Homeless Family Households",
    "Overall Chronically Homeless",
    "Overall Homeless Veterans",
    "Overall Homeless Unaccompanied Youth (Under 25)",
    "Overall Homeless - Under 18",
    "Overall Homeless - Age 18 to 24",
    "Overall Homeless - Age 25 to 34",
    "Overall Homeless - Age 35 to 44",
    "Overall Homeless - Age 45 to 54",
    "Overall Homeless - Age 55 to 64",
    "Overall Homeless - Over 64",
    "Overall Homeless - Woman",
    "Overall Homeless - Man",
    "Overall Homeless - Non-Hispanic/Latina/e/o",
    "Overall Homeless - Hispanic/Latina/e/o",
    "Overall Homeless - American Indian, Alaska Native, or Indigenous",
    "Overall Homeless - Asian or Asian American",
    "Overall Homeless - Black, African American, or African",
    "Overall Homeless - Native Hawaiian or Other Pacific Islander",
    "Overall Homeless - White",
    "Overall Homeless - Multi-Racial",
]


def main():
    sheets, sst = read_xlsb_sheets(XLSB_PATH)
    out_rows = []
    for yr in range(2007, 2025):
        ys = str(yr)
        rows = read_xlsb_rows(XLSB_PATH, sheets[ys], sst)
        hdr = rows[0]
        idx_map = {col: hdr.index(col) for col in FIELDS if col in hdr}
        for r in rows[1:]:
            if r and r[0] and str(r[0]).startswith("OR-"):
                rec = {"year": yr}
                for col in FIELDS:
                    if col in idx_map and idx_map[col] < len(r):
                        rec[col] = r[idx_map[col]]
                    else:
                        rec[col] = ""
                out_rows.append(rec)

    with open(OUT_CSV, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["year"] + FIELDS)
        writer.writeheader()
        writer.writerows(out_rows)
    print(f"Wrote {len(out_rows)} Oregon CoC-year rows to {OUT_CSV}")


if __name__ == "__main__":
    main()
