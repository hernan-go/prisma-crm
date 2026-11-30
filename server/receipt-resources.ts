import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import type {
  PaymentReceipt,
  ReceiptArtwork,
  ReceiptSnapshot,
} from '../shared/payment-receipts.js';

const genericManifest = Buffer.from('{"profile":"generic","version":"generic-v1","files":[]}');
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export const genericReceiptResources = {
  profile: 'generic' as const,
  version: 'generic-v1' as const,
  manifestHash: hash(genericManifest),
};

const versionSchema = z
  .string()
  .regex(/^institutional-[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(72);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const signer = z
  .object({ name: z.string().trim().min(1).max(48), role: z.string().trim().min(1).max(26) })
  .strict();
const manifestSchema = z
  .object({
    profile: z.literal('institutional'),
    version: versionSchema,
    name: z.string().trim().min(1).max(35),
    tagline: z.string().trim().max(38),
    address: z.array(z.string().trim().min(1).max(42)).max(2),
    signatures: z.tuple([signer, signer]),
    files: z.object({ logo: digest, firstSignature: digest, secondSignature: digest }).strict(),
  })
  .strict();

const fileNames = {
  logo: 'logo_prisma.svg',
  firstSignature: 'firma_hernan.svg',
  secondSignature: 'firma_jesica.svg',
} as const;

function bytes(path: string, max: number) {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > max) throw new Error('Invalid receipt resource size');
  const result = readFileSync(path);
  if (result.length === 0 || result.length > max) throw new Error('Invalid receipt resource size');
  return result;
}

export type ReceiptReproduction = PaymentReceipt['reproduction'];
type Resolution = { reproduction: ReceiptReproduction; artwork?: ReceiptArtwork };

function unavailable(reason: 'missing' | 'corrupt'): Resolution {
  return { reproduction: { available: false, reason } };
}

function privateDirectory(version: string, root: string | undefined) {
  if (!root || !isAbsolute(root) || !versionSchema.safeParse(version).success) return undefined;
  return join(root, version);
}

function resolveInstitutional(
  directory: string,
  version: string,
  manifestHash: string,
  includeArtwork: boolean,
): Resolution {
  try {
    const manifestBytes = bytes(join(directory, 'manifest.json'), 16_384);
    if (hash(manifestBytes) !== manifestHash) return unavailable('corrupt');
    const manifest = manifestSchema.parse(JSON.parse(manifestBytes.toString('utf8')));
    if (manifest.version !== version) return unavailable('corrupt');
    const files = (Object.keys(fileNames) as (keyof typeof fileNames)[]).map((key) => {
      const svg = bytes(join(directory, fileNames[key]), 512_000);
      if (hash(svg) !== manifest.files[key]) throw new Error('Invalid receipt resource hash');
      return svg;
    });
    if (!includeArtwork) return { reproduction: { available: true } };

    // Image-only data URLs keep the original SVG out of the administrative DOM and static build.
    const [logo, first, second] = files.map(
      (svg) => 'data:image/svg+xml;base64,' + svg.toString('base64'),
    );
    return {
      reproduction: { available: true },
      artwork: {
        logo,
        name: manifest.name,
        tagline: manifest.tagline,
        address: manifest.address,
        signatures: [
          { ...manifest.signatures[0], image: first },
          { ...manifest.signatures[1], image: second },
        ],
      },
    };
  } catch (error) {
    return unavailable(
      error instanceof Error && 'code' in error && error.code === 'ENOENT' ? 'missing' : 'corrupt',
    );
  }
}

export function receiptResourceAvailability(
  reference: { profile: string; version: string; manifestHash: string },
  load: (version: string) => Uint8Array | undefined = (version) =>
    version === 'generic-v1' ? genericManifest : undefined,
): ReceiptReproduction {
  if (reference.profile === 'institutional')
    return receiptResourcePresentation(reference, false).reproduction;
  const manifest = load(reference.version);
  if (!manifest) return { available: false, reason: 'missing' };
  if (reference.profile !== 'generic' || hash(manifest) !== reference.manifestHash)
    return { available: false, reason: 'corrupt' };
  return { available: true };
}

export function receiptResourcePresentation(
  reference: { profile: string; version: string; manifestHash: string },
  includeArtwork = true,
  root = process.env.RECEIPT_PRIVATE_RESOURCES_DIR,
): Resolution {
  if (reference.profile !== 'institutional')
    return { reproduction: receiptResourceAvailability(reference) };
  const directory = privateDirectory(reference.version, root);
  return directory
    ? resolveInstitutional(directory, reference.version, reference.manifestHash, includeArtwork)
    : unavailable('missing');
}

export function resourcesForNewReceipt(): ReceiptSnapshot['resources'] {
  const version = process.env.RECEIPT_ACTIVE_RESOURCE_VERSION;
  if (!version) return genericReceiptResources;
  const manifestHash = process.env.RECEIPT_ACTIVE_RESOURCE_SHA256 ?? '';
  if (!versionSchema.safeParse(version).success || !digest.safeParse(manifestHash).success)
    throw new Error('Invalid active receipt resource descriptor');
  return { profile: 'institutional', version, manifestHash };
}
