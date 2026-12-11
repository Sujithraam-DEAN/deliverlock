import fs from 'fs';
import os from 'os';
import path from 'path';

export interface LocalDeliverable {
  id: string;
  user_id: string;
  title: string;
  amount_cents: number;
  currency: string;
  client_email?: string | null;
  share_slug: string;
  preview_file_key: string | null;
  raw_file_key: string;
  master_file_key?: string;
  status: string;
  created_at: string;
  profiles?: {
    email: string;
    full_name: string | null;
  };
}

export interface LocalDownloadToken {
  id: string;
  deliverable_id: string;
  client_email: string;
  token_hash: string;
  raw_token: string;
  claim_url?: string;
  download_count: number;
  max_downloads: number;
  status: 'active' | 'revoked' | 'expired';
  expires_at: string;
  created_at: string;
}

export const DEFAULT_USER = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'sujithraam8@gmail.com',
  full_name: 'Freelancer',
};

const REPO_SCRATCH_DIR = path.join(process.cwd(), 'scratch');
const TMP_SCRATCH_DIR = path.join(os.tmpdir(), 'deliverlock-scratch');

function getWritableStoreDir(): string {
  // Vercel serverless filesystems are read-only outside /tmp
  if (process.env.VERCEL) {
    return TMP_SCRATCH_DIR;
  }
  try {
    if (!fs.existsSync(REPO_SCRATCH_DIR)) {
      fs.mkdirSync(REPO_SCRATCH_DIR, { recursive: true });
    }
    fs.accessSync(REPO_SCRATCH_DIR, fs.constants.W_OK);
    return REPO_SCRATCH_DIR;
  } catch {
    return TMP_SCRATCH_DIR;
  }
}

function getStorePaths(filename: string): { readPath: string; writePath: string } {
  const writeDir = getWritableStoreDir();
  const writePath = path.join(/*turbopackIgnore: true*/ writeDir, filename);
  const seedPath = path.join(process.cwd(), 'scratch', filename);
  const readPath = fs.existsSync(/*turbopackIgnore: true*/ writePath) ? writePath : seedPath;
  return { readPath, writePath };
}

function ensureStoreDir(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// --- Deliverables Store ---

export function readLocalDeliverables(): LocalDeliverable[] {
  try {
    const { readPath } = getStorePaths('deliverables_store.json');
    if (!fs.existsSync(readPath)) {
      return [];
    }
    const raw = fs.readFileSync(readPath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading local deliverables store:', err);
    return [];
  }
}

export function writeLocalDeliverables(deliverables: LocalDeliverable[]): void {
  try {
    const { writePath } = getStorePaths('deliverables_store.json');
    ensureStoreDir(writePath);
    fs.writeFileSync(writePath, JSON.stringify(deliverables, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing local deliverables store:', err);
  }
}

export function saveLocalDeliverable(deliverable: LocalDeliverable): LocalDeliverable {
  const all = readLocalDeliverables();
  const existingIdx = all.findIndex((d) => d.id === deliverable.id || d.share_slug === deliverable.share_slug);
  if (existingIdx >= 0) {
    all[existingIdx] = { ...all[existingIdx], ...deliverable };
  } else {
    all.unshift(deliverable);
  }
  writeLocalDeliverables(all);
  return deliverable;
}

export function getLocalDeliverableBySlug(slug: string): LocalDeliverable | null {
  const all = readLocalDeliverables();
  return all.find((d) => d.share_slug === slug) || null;
}

export function getLocalDeliverableById(id: string): LocalDeliverable | null {
  const all = readLocalDeliverables();
  return all.find((d) => d.id === id || d.share_slug === id) || null;
}

export function getLocalDeliverablesByUser(userId: string): LocalDeliverable[] {
  const all = readLocalDeliverables();
  return all.filter((d) => d.user_id === userId || userId === DEFAULT_USER.id);
}

export function updateLocalDeliverable(idOrSlug: string, updates: Partial<LocalDeliverable>): LocalDeliverable | null {
  const all = readLocalDeliverables();
  const idx = all.findIndex((d) => d.id === idOrSlug || d.share_slug === idOrSlug);
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...updates };
    writeLocalDeliverables(all);
    return all[idx];
  }
  return null;
}

// --- Download Tokens Store ---

export function readLocalTokens(): LocalDownloadToken[] {
  try {
    const { readPath } = getStorePaths('download_tokens_store.json');
    if (!fs.existsSync(readPath)) {
      return [];
    }
    const raw = fs.readFileSync(readPath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading local tokens store:', err);
    return [];
  }
}

export function writeLocalTokens(tokens: LocalDownloadToken[]): void {
  try {
    const { writePath } = getStorePaths('download_tokens_store.json');
    ensureStoreDir(writePath);
    fs.writeFileSync(writePath, JSON.stringify(tokens, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing local tokens store:', err);
  }
}

export function saveLocalDownloadToken(token: LocalDownloadToken): LocalDownloadToken {
  const all = readLocalTokens();
  const idx = all.findIndex((t) => t.id === token.id || t.token_hash === token.token_hash || t.raw_token === token.raw_token);
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...token };
  } else {
    all.unshift(token);
  }
  writeLocalTokens(all);
  return token;
}

export function getLocalDownloadTokenByHash(tokenHash: string): LocalDownloadToken | null {
  const all = readLocalTokens();
  return all.find((t) => t.token_hash === tokenHash) || null;
}

export function getLocalDownloadTokenByRaw(rawToken: string): LocalDownloadToken | null {
  const all = readLocalTokens();
  return all.find((t) => t.raw_token === rawToken || t.token_hash === rawToken) || null;
}

export function getLocalDownloadTokenByDeliverableId(deliverableId: string): LocalDownloadToken | null {
  const all = readLocalTokens();
  return all.find((t) => t.deliverable_id === deliverableId && t.status === 'active') || all.find((t) => t.deliverable_id === deliverableId) || null;
}

export function updateLocalDownloadToken(idOrHashOrRaw: string, updates: Partial<LocalDownloadToken>): LocalDownloadToken | null {
  const all = readLocalTokens();
  const idx = all.findIndex((t) => t.id === idOrHashOrRaw || t.token_hash === idOrHashOrRaw || t.raw_token === idOrHashOrRaw);
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...updates };
    writeLocalTokens(all);
    return all[idx];
  }
  return null;
}
