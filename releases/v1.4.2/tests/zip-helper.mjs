import assert from 'node:assert/strict';

// Read the standard ZIP local records independently of the writer. Python's
// zipfile CRC/integrity check is also run on the generated release examples.
export function readStoredZip(archive) {
  const buffer = Buffer.from(archive);
  const files = new Map();
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(buffer.readUInt16LE(offset + 8), 0, 'stored ZIP method');
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    files.set(name, buffer.subarray(start, start + size));
    offset = start + size;
  }
  assert.equal(buffer.readUInt32LE(offset), 0x02014b50, 'central directory follows data');
  assert.equal(buffer.readUInt32LE(buffer.length - 22), 0x06054b50, 'complete ZIP end record');
  return files;
}

