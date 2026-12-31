/**
 * The `Buffer` that the bundler gives the browser cannot write 64-bit integers, and the addresses and instructions
 * of the program are built with those writers. Node has them, so only the browser is patched.
 */
const proto = Buffer.prototype as Partial<Pick<Buffer, 'writeBigUInt64LE' | 'writeBigInt64LE'>>;
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

proto.writeBigUInt64LE ??= function (this: Buffer, value: bigint, offset = 0) {
  view(this).setBigUint64(offset, value, true);
  return offset + 8;
};
proto.writeBigInt64LE ??= function (this: Buffer, value: bigint, offset = 0) {
  view(this).setBigInt64(offset, value, true);
  return offset + 8;
};

export {};
