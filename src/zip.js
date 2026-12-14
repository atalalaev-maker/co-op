function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit=0;bit<8;bit++) crc = (crc>>>1) ^ ((crc&1) ? 0xedb88320 : 0);
  }
  return (crc^0xffffffff)>>>0;
}

// A ZIP with one uncompressed UTF-8 entry, suitable for itch.io's HTML upload.
export function singleFileZip(filename, contents) {
  const encoder = new TextEncoder();
  const name = encoder.encode(filename);
  const body = encoder.encode(contents);
  const central = 30+name.length+body.length;
  const end = central+46+name.length;
  const bytes = new Uint8Array(end+22);
  const view = new DataView(bytes.buffer);
  const u16 = (offset,value)=>view.setUint16(offset,value,true);
  const u32 = (offset,value)=>view.setUint32(offset,value,true);
  const checksum = crc32(body);
  const dosDate = 33;
  u32(0,0x04034b50); u16(4,20); u16(6,0x800); u16(12,dosDate);
  u32(14,checksum); u32(18,body.length); u32(22,body.length); u16(26,name.length);
  bytes.set(name,30);
  bytes.set(body,30+name.length);
  u32(central,0x02014b50); u16(central+4,20); u16(central+6,20); u16(central+8,0x800); u16(central+14,dosDate);
  u32(central+16,checksum); u32(central+20,body.length); u32(central+24,body.length); u16(central+28,name.length);
  bytes.set(name,central+46);
  u32(end,0x06054b50); u16(end+8,1); u16(end+10,1); u32(end+12,end-central); u32(end+16,central);
  return bytes;
}
