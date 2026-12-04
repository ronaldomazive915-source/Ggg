import { db } from '../db/index.ts';
import { systemSettings } from '../db/schema.ts';

let seeded = false;

export async function ensureInitialSeed() {
  if (seeded) return;
  seeded = true;

  try {
    // Only initialize default system settings; never insert fictional catalog items.
    await db
      .insert(systemSettings)
      .values([
        {
          key: 'downloads',
          valueJson: { globalEnabled: true, tokenTtlMinutes: 15 },
        },
        {
          key: 'embed',
          valueJson: {
            domain: 'https://vagaplay.stream',
            allowAllOrigins: true,
            autoplayDefault: false,
          },
        },
        {
          key: 'uploads',
          valueJson: {
            maxFileSizeMb: 500,
            allowedFormats: ['mp4', 'webm', 'mkv', 'vtt', 'srt', 'jpg', 'png', 'webp'],
          },
        },
      ])
      .onConflictDoNothing();
  } catch (error) {
    console.error('Settings initialization warning:', error);
  }
}
