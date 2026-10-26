import {NextResponse} from 'next/server';
import {execFile, spawn} from 'child_process';
import {promisify} from 'util';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const execFileAsync = promisify(execFile);

export const dynamic = 'force-dynamic';

/**
 * Reads current macOS clipboard text via pbpaste so the web workspace stays in sync
 * with real Cmd+C actions across macOS.
 */
export async function GET() {
  if (process.platform !== 'darwin') {
    return NextResponse.json({platform: process.platform, text: null});
  }

  try {
    const {stdout} = await execFileAsync('/usr/bin/pbpaste', [], {
      timeout: 1500,
      maxBuffer: 5 * 1024 * 1024,
    });
    return NextResponse.json({
      platform: 'darwin',
      text: stdout || '',
    });
  } catch {
    return NextResponse.json({platform: 'darwin', text: null});
  }
}

/**
 * Copies text or image to macOS NSPasteboard and optionally triggers native auto-paste
 * at the active cursor position.
 */
export async function POST(request: Request) {
  if (process.platform !== 'darwin') {
    return NextResponse.json({ok: false, reason: 'not_darwin'});
  }

  try {
    const body = await request.json();
    const content = typeof body.content === 'string' ? body.content : '';
    const type = typeof body.type === 'string' ? body.type : 'text';
    const autoPaste = Boolean(body.autoPaste);

    if (!content) {
      return NextResponse.json({ok: false, reason: 'empty_content'}, {status: 400});
    }

    if (type === 'image' && content.startsWith('data:image/')) {
      // Extract base64 payload if PNG/JPEG data URI
      const base64Match = content.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (base64Match) {
        const tmpFile = path.join(os.tmpdir(), `macclip_img_${Date.now()}.png`);
        const buffer = Buffer.from(base64Match[2], 'base64');
        await fs.writeFile(tmpFile, buffer);
        try {
          await execFileAsync(
            '/usr/bin/osascript',
            [
              '-e',
              `set the clipboard to (read (POSIX file "${tmpFile}") as «class PNGf»)`,
            ],
            {timeout: 2000}
          );
        } finally {
          await fs.unlink(tmpFile).catch(() => {});
        }
      } else {
        await copyTextViaPbcopy(content);
      }
    } else {
      await copyTextViaPbcopy(content);
    }

    if (autoPaste) {
      try {
        await execFileAsync(
          '/usr/bin/osascript',
          [
            '-e',
            'tell application "System Events" to keystroke "v" using command down',
          ],
          {timeout: 2000}
        );
      } catch {
        // Ignore if System Events accessibility is not yet enabled for browser host
      }
    }

    return NextResponse.json({ok: true});
  } catch (err) {
    return NextResponse.json(
      {ok: false, error: err instanceof Error ? err.message : 'unknown'},
      {status: 500}
    );
  }
}

function copyTextViaPbcopy(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('/usr/bin/pbcopy');
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`pbcopy exited with ${code}`));
    });
    proc.stdin.write(text, 'utf8');
    proc.stdin.end();
  });
}

