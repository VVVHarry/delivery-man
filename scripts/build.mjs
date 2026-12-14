import { build, context } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

// A classic script also works on file:// (including school computers without a server).
const serve = process.argv.includes('--serve')
const options = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  loader: { '.mp3': 'dataurl' },
  format: 'iife',
  target: 'es2020',
  // Escape embedded shader newlines in the checked-in bundle; retain the
  // original GLSL strings (including whitespace) at runtime.
  supported: serve ? {} : { 'template-literal': false },
  outfile: 'assets/game.js',
  minify: !serve,
  legalComments: 'inline',
  logLevel: 'info',
}

if (serve) {
  const ctx = await context(options)
  await ctx.watch()
  await ctx.serve({ servedir: '.', host: '127.0.0.1', port: 5173 })
} else {
  await build(options)
  // One file for classmates to share. Keep the working copy modular.
  const text = (path) => readFile(path, 'utf8')
  const data = async (path, type) => `data:${type};base64,${(await readFile(path)).toString('base64')}`
  let [page, code, css, icon, licences] = await Promise.all([
    text('index.html'),
    text(options.outfile),
    Promise.all(['game', 'hud', 'impact', 'panels'].map((name) => text(`styles/${name}.css`))),
    data('assets/mark.svg', 'image/svg+xml'),
    Promise.all(
      ['three-LICENSE', 'fonts/EXO-OFL', 'fonts/SMILEY-OFL', 'sound/CREDITS', 'apache-2.0', 'cdla-2.0'].map(
        (name) => text(`assets/${name}.txt`)
      )
    ),
  ])
  licences.push(await text('DATA.md'))
  let styles = css.join('\n')
  const fonts = [...styles.matchAll(/\.\.\/(assets\/fonts\/[\w.-]+\.woff2)/g)]
  await Promise.all(
    fonts.map(async ([url, path]) => {
      const src = await data(path, 'font/woff2')
      styles = styles.replaceAll(url, src)
    })
  )
  page = page
    .replace('./assets/mark.svg', icon)
    .replace(/ +<link rel="stylesheet".*\n/g, '')
    .replace('  <script defer src="./assets/game.js"></script>', () => `  <style>${styles}</style>`)
    .replace(
      '</body>',
      () => `<script type="text/plain" id="licences">${licences.join('\n\n')}</script>
  <script>${code.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`
    )
  await mkdir('dist', { recursive: true })
  await writeFile('dist/index.html', page)
}
