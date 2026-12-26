// Run from BatchLive. The reference is only read, never imported or executed.
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const root = 'src/renderer/src'
const project = process.argv[2] || '../batchTrainerLive'
const reference = path.resolve(project, root)
const here = path.resolve(root)
if (!fs.existsSync(path.join(reference, 'engine/executive.ts')) || reference === here) {
  throw Error('Pass the path to a separate BatchLiveTrainer checkout')
}
const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed })
const courseFile = /(?:^|\/)(?:course|dv09|operateDv09|advanced(Case|Trial)|use7017|workshop|vimPractice|troubleshootingStation|progressStore|assessment)|workshop|\/lessons?\//i
const scope = file => courseFile.test(file) ? 'course' : 'general'
const tagName = n => n?.getText().replace(/^['"]|['"]$/g, '') || ''
const callback = name => /^(?:on[A-Z]|action$|execute$|run$|handler$|open$|submit$)/.test(name)
const propName = p => tagName(p.name)
const fn = n => !!n && (ts.isArrowFunction(n) || ts.isFunctionExpression(n))
const exposed = n => n.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)

function scan(base) {
  const rows = []
  const files = fs.readdirSync(base, { recursive: true, encoding: 'utf8' })
    .filter(name => /\.tsx?$/.test(name) && !name.endsWith('.d.ts'))
    .map(name => name.replaceAll('\\', '/')).sort()
  for (const file of files) {
    const code = fs.readFileSync(path.join(base, file), 'utf8')
    const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
    if (tree.parseDiagnostics.length) throw Error('Cannot parse ' + file)
    const norm = node => printer.printNode(ts.EmitHint.Unspecified, node, tree).trim()
    const engine = /^(?:engine|ui)\//.test(file)
    function put(n, kind, name, event, identity, body, disabled = '') {
      const line = tree.getLineAndCharacterOfPosition(n.getStart()).line + 1
      rows.push({ file, line, kind, name, event, identity, body: norm(body), disabled })
    }
    function visit(n) {
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const tag = tagName(n.tagName)
        const attrs = n.attributes.properties.filter(ts.isJsxAttribute)
        const controls = attrs.filter(p => callback(propName(p)))
        const names = ['aria-label', 'title', 'label', 'name', 'data-testid']
        const caption = names.map(a => attrs.find(p => propName(p) === a)).find(Boolean)
        const child = ts.isJsxOpeningElement(n) ? n.parent.children.find(ts.isJsxText)?.text.trim() : ''
        const identity = caption?.initializer?.getText() || child || ''
        const disabled = attrs.find(p => /^(disabled|off|unavailable|aria-disabled)$/.test(propName(p)))
        const flag = disabled ? (/^({true})?$/.test(disabled.initializer?.getText() || '') || ts.isStringLiteral(disabled.initializer) ? 'static' : 'conditional') : ''
        const kind = /dialog|modal/i.test(tag) ? 'dialog' : /menu/i.test(tag) ? 'menu' :
          /ribbon|tool|^btn$/i.test(tag) ? 'toolbar' : /button/i.test(tag) ? 'button' : 'input'
        if (controls.length) {
          for (const p of controls) put(n, kind, tag, propName(p), identity, p, flag)
        } else if (kind !== 'input' || /^(input|select|textarea|a)$/.test(tag)) {
          put(n, kind, tag, 'render', identity, n, flag)
        }
      }
      if (ts.isObjectLiteralExpression(n)) {
        const props = n.properties
        const title = props.find(p => /^(label|title|text|caption)$/.test(propName(p)))
        const clicks = props.filter(p => callback(propName(p)) || propName(p) === 'submenu')
        if (title && (clicks.length || props.some(p => propName(p) === 'disabled'))) {
          const disabled = props.find(p => propName(p) === 'disabled')?.initializer
          const flag = disabled ? (ts.isStringLiteral(disabled) || disabled.kind === ts.SyntaxKind.TrueKeyword ? 'static' : 'conditional') : ''
          for (const p of clicks.length ? clicks : [title]) put(n, 'menu', 'item', propName(p), title.getText(), p, flag)
        }
        if (engine) for (const p of props) {
          if (ts.isMethodDeclaration(p) || fn(p.initializer)) put(p, 'action', propName(p), 'call', '', p)
        }
      }
      if (engine && ts.isFunctionDeclaration(n) && exposed(n) && n.body) put(n, 'function', propName(n), 'call', '', n)
      if (engine && ts.isVariableStatement(n) && exposed(n)) for (const d of n.declarationList.declarations) {
        if (fn(d.initializer)) put(d, 'function', propName(d), 'call', '', d)
      }
      ts.forEachChild(n, visit)
    }
    visit(tree)
  }
  return rows
}

function key(row) {
  return JSON.stringify([row.file, row.kind, row.name, row.event, row.identity])
}

const local = new Map()
for (const row of scan(here)) {
  const k = key(row)
  if (!local.has(k)) local.set(k, [])
  local.get(k).push(row)
}
const rows = scan(reference)
const candidates = row => local.get(key(row)) || []
// Match exact implementations first, so a different handler cannot consume a later identical match.
for (const exact of [true, false]) for (const row of rows) {
  if (row.match) continue
  const list = candidates(row)
  const index = list.findIndex(c => !exact || (c.body === row.body && c.disabled === row.disabled))
  if (index < 0) continue
  row.match = list.splice(index, 1)[0]
  row.status = exact ? 'same' : 'changed'
}
const totals = {}
const output = ['scope\tTrainer file\tline\tkind\tcontrol or function\tevent\tdisabled\tmatch\tBatchLive line']
for (const r of rows) {
  const group = scope(r.file)
  const status = r.status || 'unmatched'
  totals[group] ??= {}
  totals[group][status] = (totals[group][status] || 0) + 1
  // Do not copy lessons, labels, code or data values into the inventory.
  output.push([group, r.file, r.line, r.kind, /^[A-Za-z0-9_$.]+$/.test(r.name) ? r.name : 'dynamic',
    r.event, r.disabled, status, r.match?.line ?? '-'].join('\t'))
}
fs.mkdirSync('docs', { recursive: true })
fs.writeFileSync('docs/activity-comparison.tsv', output.join('\n') + '\n')
console.log(rows.length, 'reference entries', totals)
