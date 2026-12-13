// Fabrication d'un fichier .zip, écrit au fil de l'eau (export des données,
// décembre 2026). Aucune bibliothèque : le format zip est simple, et Node
// fournit la compression (zlib.deflateRawSync) et la somme de contrôle
// (zlib.crc32).
//
// Un fichier .zip, c'est :
//   - pour chaque fichier : un en-tête « local », puis son contenu ;
//   - à la fin : le « répertoire central » (la liste de tous les fichiers,
//     avec la place de chacun), puis un petit bloc de fin.
//
// Les noms sont en UTF-8 (drapeau 0x0800 : accents lus correctement par
// Windows, macOS et Linux). Les textes sont compressés ; les photos JPEG,
// déjà compressées, sont rangées telles quelles.
//
// Limites (pas de « zip64 ») : 65 535 fichiers et 4 Go en tout. Au-delà,
// une erreur est levée plutôt qu'un fichier abîmé.
//
//   const zip = createZipWriter(flux);   // flux : réponse HTTP (ou autre)
//   await zip.add('dossier/nom.md', Buffer.from(texte));
//   await zip.add('photos/x.jpg', jpeg, { store: true });
//   await zip.finish();

import zlib from 'node:zlib';

const MAX_ENTRIES = 0xffff;
const MAX_OFFSET = 0xffffffff;
const UTF8 = 0x0800;

// Date et heure au format MS-DOS (deux nombres de 16 bits, heure locale)
function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

export function createZipWriter(out, { date = new Date() } = {}) {
  const stamp = dosDateTime(date);
  const entries = [];
  const names = new Set();
  let offset = 0;
  let closed = false;
  out.once?.('close', () => { closed = true; });

  // Écrit un morceau en respectant le rythme du lecteur (« drain ») ;
  // échoue si la connexion a été fermée entre-temps
  function write(buffer) {
    if (closed || out.destroyed) return Promise.reject(new Error('zip: stream closed'));
    offset += buffer.length;
    if (offset > MAX_OFFSET) return Promise.reject(new Error('zip: too large'));
    if (out.write(buffer)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const onDrain = () => { cleanup(); resolve(); };
      const onClose = () => { cleanup(); reject(new Error('zip: stream closed')); };
      const cleanup = () => { out.off('drain', onDrain); out.off('close', onClose); };
      out.on('drain', onDrain);
      out.on('close', onClose);
    });
  }

  async function add(name, content, { store = false } = {}) {
    if (typeof name !== 'string' || !name || name.startsWith('/') || name.split('/').includes('..')) throw new Error('zip: bad name');
    if (names.has(name)) throw new Error('zip: duplicate name');
    if (entries.length >= MAX_ENTRIES) throw new Error('zip: too many files');
    names.add(name);
    const data = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = zlib.crc32(data) >>> 0;
    const packed = store ? data : zlib.deflateRawSync(data);
    const method = store ? 0 : 8;
    const entry = { nameBytes, crc, method, size: data.length, packedSize: packed.length, offset };

    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);            // version nécessaire : 2.0
    header.writeUInt16LE(UTF8, 6);
    header.writeUInt16LE(method, 8);
    header.writeUInt16LE(stamp.time, 10);
    header.writeUInt16LE(stamp.date, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    header.writeUInt16LE(0, 28);            // pas de champ « extra »
    await write(Buffer.concat([header, nameBytes]));
    await write(packed);
    entries.push(entry);
  }

  async function finish() {
    const start = offset;
    const parts = [];
    for (const e of entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(20, 4);               // fait par : version 2.0
      h.writeUInt16LE(20, 6);
      h.writeUInt16LE(UTF8, 8);
      h.writeUInt16LE(e.method, 10);
      h.writeUInt16LE(stamp.time, 12);
      h.writeUInt16LE(stamp.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.packedSize, 20);
      h.writeUInt32LE(e.size, 24);
      h.writeUInt16LE(e.nameBytes.length, 28);
      // extra, commentaire, disque, attributs : zéro
      h.writeUInt32LE(e.offset, 42);
      parts.push(h, e.nameBytes);
    }
    const central = Buffer.concat(parts);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(central.length, 12);
    end.writeUInt32LE(start, 16);
    await write(Buffer.concat([central, end]));
  }

  return { add, finish, count: () => entries.length };
}

// Lecture d'un .zip fabriqué ci-dessus (tests seulement) : { nom: Buffer }
export function readZip(buffer) {
  const endAt = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (endAt < 0) throw new Error('zip: no end record');
  const count = buffer.readUInt16LE(endAt + 10);
  let pos = buffer.readUInt32LE(endAt + 16);
  const files = {};
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) throw new Error('zip: bad central entry');
    const method = buffer.readUInt16LE(pos + 10);
    const crc = buffer.readUInt32LE(pos + 16);
    const packedSize = buffer.readUInt32LE(pos + 20);
    const nameLength = buffer.readUInt16LE(pos + 28);
    const local = buffer.readUInt32LE(pos + 42);
    const name = buffer.subarray(pos + 46, pos + 46 + nameLength).toString('utf8');
    const dataAt = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const packed = buffer.subarray(dataAt, dataAt + packedSize);
    const data = method === 8 ? zlib.inflateRawSync(packed) : Buffer.from(packed);
    if ((zlib.crc32(data) >>> 0) !== crc) throw new Error(`zip: bad crc for ${name}`);
    files[name] = data;
    pos += 46 + nameLength;
  }
  return files;
}
