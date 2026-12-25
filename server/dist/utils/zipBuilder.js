"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildZipBuffer = buildZipBuffer;
const zlib_1 = __importDefault(require("zlib"));
// Precompute standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
        c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}
/**
 * Builds a standards-compliant ZIP archive Buffer using DEFLATE compression.
 * Uses only Node.js built-in zlib (no external dependencies required).
 */
function buildZipBuffer(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) |
        ((now.getMinutes() & 0x3f) << 5) |
        ((now.getSeconds() >> 1) & 0x1f);
    const dosDate = (((Math.max(now.getFullYear(), 1980) - 1980) & 0x7f) << 9) |
        (((now.getMonth() + 1) & 0x0f) << 5) |
        (now.getDate() & 0x1f);
    for (const entry of entries) {
        const nameBuf = Buffer.from(entry.name, 'utf-8');
        const uncompressed = entry.data;
        const compressed = zlib_1.default.deflateRawSync(uncompressed, { level: 6 });
        const crc = crc32(uncompressed);
        // Local File Header (30 bytes + filename)
        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
        localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
        localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
        localHeader.writeUInt16LE(8, 8); // Compression method: 8 = DEFLATE
        localHeader.writeUInt16LE(dosTime, 10);
        localHeader.writeUInt16LE(dosDate, 12);
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(uncompressed.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28); // Extra field length
        localParts.push(localHeader, nameBuf, compressed);
        // Central Directory Header (46 bytes + filename)
        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
        centralHeader.writeUInt16LE(20, 4); // Version made by
        centralHeader.writeUInt16LE(20, 6); // Version needed
        centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
        centralHeader.writeUInt16LE(8, 10); // DEFLATE
        centralHeader.writeUInt16LE(dosTime, 12);
        centralHeader.writeUInt16LE(dosDate, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(compressed.length, 20);
        centralHeader.writeUInt32LE(uncompressed.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30); // Extra length
        centralHeader.writeUInt16LE(0, 32); // Comment length
        centralHeader.writeUInt16LE(0, 34); // Disk start
        centralHeader.writeUInt16LE(0, 36); // Internal attrs
        centralHeader.writeUInt32LE(0, 38); // External attrs
        centralHeader.writeUInt32LE(offset, 42); // Relative offset of local header
        centralParts.push(centralHeader, nameBuf);
        offset += localHeader.length + nameBuf.length + compressed.length;
    }
    const centralDirBuf = Buffer.concat(centralParts);
    const endOfCentralDir = Buffer.alloc(22);
    endOfCentralDir.writeUInt32LE(0x06054b50, 0); // EOCD signature
    endOfCentralDir.writeUInt16LE(0, 4); // Disk number
    endOfCentralDir.writeUInt16LE(0, 6); // Central dir disk
    endOfCentralDir.writeUInt16LE(entries.length, 8); // Entries on disk
    endOfCentralDir.writeUInt16LE(entries.length, 10); // Total entries
    endOfCentralDir.writeUInt32LE(centralDirBuf.length, 12); // Central dir size
    endOfCentralDir.writeUInt32LE(offset, 16); // Central dir offset
    endOfCentralDir.writeUInt16LE(0, 20); // Comment length
    return Buffer.concat([...localParts, centralDirBuf, endOfCentralDir]);
}
