import { PublicKey } from '@solana/web3.js';
import idl from '../packages/core/src/idl.json' with { type: 'json' };

/** The fields of a voyage account as the IDL names them; an address and a number may also be a string. */
export type Fields = Record<string, PublicKey | bigint | number | string>;

/** The bytes of a voyage account, in the field order of the program. */
export function voyageBytes(values: Fields): Buffer {
  const parts = idl.types.find((t) => t.name === 'Voyage')!.type.fields.map(({ name, type }) => {
    const value = values[name]!;
    if (type === 'pubkey') return new PublicKey(value as PublicKey | string).toBuffer();
    const bytes = Buffer.alloc(type === 'u8' ? 1 : 8);
    if (type === 'u8') bytes.writeUInt8(Number(value));
    else bytes.writeBigInt64LE(BigInt(value as bigint | string));
    return bytes;
  });
  return Buffer.concat([Buffer.from(idl.accounts.find((a) => a.name === 'Voyage')!.discriminator), ...parts]);
}
