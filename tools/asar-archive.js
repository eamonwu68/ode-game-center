'use strict';
/**
 * Minimal, dependency-free Electron ASAR reader/writer (CommonJS, Node >= 10).
 * Used by the installer-time patcher, which runs with the target ODE Electron
 * executable in ELECTRON_RUN_AS_NODE mode. Only regular packed files are
 * modified; link/unpacked entries are preserved in the header when present.
 */
const fs = require('fs');
// When this module runs inside Electron's Node mode, Electron patches fs to
// transparently look inside *.asar paths. We need raw file access to rewrite
// the archive itself, so disable the ASAR fs wrapper for our process.
try { process.noAsar = true; } catch (e) { /* plain Node */ }

function align4(n) { return Math.ceil(n / 4) * 4; }

function readExact(fd, buffer, length, position) {
  let got = 0;
  while (got < length) {
    const n = fs.readSync(fd, buffer, got, length - got, position + got);
    if (!n) throw new Error('Unexpected end of ASAR archive');
    got += n;
  }
}

function readArchive(archivePath) {
  const fd = fs.openSync(archivePath, 'r');
  let sizeBuf;
  let headerBuf;
  try {
    sizeBuf = Buffer.alloc(8);
    readExact(fd, sizeBuf, 8, 0);
    const payloadSize = sizeBuf.readUInt32LE(0);
    if (payloadSize !== 4) throw new Error('Unsupported ASAR size pickle: ' + payloadSize);
    const headerBufLength = sizeBuf.readUInt32LE(4);
    headerBuf = Buffer.alloc(headerBufLength);
    readExact(fd, headerBuf, headerBufLength, 8);
    const headerPayloadSize = headerBuf.readUInt32LE(0);
    if (headerPayloadSize + 4 !== headerBufLength) throw new Error('Invalid ASAR header pickle size');
    const jsonLength = headerBuf.readInt32LE(4);
    if (jsonLength < 2 || 8 + jsonLength > headerBuf.length) throw new Error('Invalid ASAR header JSON length');
    const header = JSON.parse(headerBuf.slice(8, 8 + jsonLength).toString('utf8'));
    const baseOffset = 8 + headerBufLength;
    const files = new Map();
    function walk(node, prefix) {
      const entries = node && node.files;
      if (!entries) return;
      Object.keys(entries).forEach(function (name) {
        const child = entries[name];
        const childPath = prefix ? prefix + '/' + name : name;
        if (child && child.files) walk(child, childPath);
        else if (child && child.link !== undefined) files.set(childPath, { link: child.link });
        else if (child && child.unpacked) files.set(childPath, { unpacked: true, size: child.size });
        else {
          const data = Buffer.alloc(child.size || 0);
          if (child.size) readExact(fd, data, child.size, baseOffset + parseInt(child.offset, 10));
          const entry = { data: data };
          if (child.executable) entry.executable = true;
          files.set(childPath, entry);
        }
      });
    }
    walk(header, '');
    return { files: files, headerBytes: headerBufLength, fileSize: fs.fstatSync(fd).size };
  } finally {
    fs.closeSync(fd);
  }
}

function buildArchive(files) {
  const root = { files: {} };
  const paths = Array.from(files.keys()).sort();
  let offset = 0;
  const dataParts = [];
  paths.forEach(function (filePath) {
    const parts = filePath.split('/').filter(Boolean);
    if (!parts.length) return;
    let dir = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      if (!dir.files[parts[i]]) dir.files[parts[i]] = { files: {} };
      dir = dir.files[parts[i]];
      if (!dir.files) throw new Error('ASAR path conflict at ' + filePath);
    }
    const name = parts[parts.length - 1];
    const entry = files.get(filePath);
    if (entry.link !== undefined) dir.files[name] = { link: entry.link };
    else if (entry.unpacked) dir.files[name] = { size: entry.size, unpacked: true };
    else {
      const data = entry.data || Buffer.alloc(0);
      dir.files[name] = { size: data.length, offset: String(offset) };
      if (entry.executable) dir.files[name].executable = true;
      offset += data.length;
      dataParts.push(data);
    }
  });
  const json = Buffer.from(JSON.stringify(root), 'utf8');
  const payload = Buffer.alloc(align4(4 + json.length));
  payload.writeInt32LE(json.length, 0);
  json.copy(payload, 4);
  const headerBuf = Buffer.alloc(4 + payload.length);
  headerBuf.writeUInt32LE(payload.length, 0);
  payload.copy(headerBuf, 4);
  const sizeBuf = Buffer.alloc(8);
  sizeBuf.writeUInt32LE(4, 0);
  sizeBuf.writeUInt32LE(headerBuf.length, 4);
  return { prefix: Buffer.concat([sizeBuf, headerBuf]), dataParts: dataParts, size: 8 + headerBuf.length + offset };
}

function writeArchive(archivePath, files) {
  const archive = buildArchive(files);
  const fd = fs.openSync(archivePath, 'w');
  try {
    function writeAll(buf) {
      let written = 0;
      while (written < buf.length) written += fs.writeSync(fd, buf, written, buf.length - written);
    }
    writeAll(archive.prefix);
    archive.dataParts.forEach(writeAll);
  } finally {
    fs.closeSync(fd);
  }
  return archive.size;
}

module.exports = { readArchive: readArchive, buildArchive: buildArchive, writeArchive: writeArchive };
