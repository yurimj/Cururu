import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { EJSON } from 'bson';

// Verifica também o artefato distribuído: a resolução ESM/CommonJS do Vite
// pode diferir da importação do TypeScript direto no Node.
const modulo = process.argv.includes('--build')
  ? new URL(`../dist/assets/${(await readdir(new URL('../dist/assets/', import.meta.url))).find(nome => /^filtro-mongo-.*\.js$/.test(nome))}`, import.meta.url)
  : new URL('../src/filtro-mongo.ts', import.meta.url);
const { prepararFiltroMongo } = await import(modulo.href);

const ler = (texto) => EJSON.parse(prepararFiltroMongo(texto), { relaxed: false });
const filtro = ler(`{
  Created: { $gt: ISODate("2026-06-30T00:00:00.000Z") },
  Processo: "Processo-Exemplo",
  ChaveRastreio: { $in: ["RASTREIO-EXEMPLO-001"] }
}`);
assert.equal(filtro.Created.$gt.toISOString(), '2026-06-30T00:00:00.000Z');
assert.deepEqual(filtro.ChaveRastreio.$in, ['RASTREIO-EXEMPLO-001']);
assert.equal(filtro.Processo, 'Processo-Exemplo');
const tipos = ler(`{
  // Notação copiada do Compass, inclusive vírgula final.
  id: ObjectId('5e349915cebae490877d561d'),
  data: new Date('2026-06-30'),
  longo: NumberLong('9007199254740993'),
  inteiro: NumberInt(42), decimal: NumberDecimal('1.25'),
  nome: /^sa[ií]da/i, minimo: MinKey(), maximo: MaxKey(),
  ordem: { z: 1, a: 2 },
}`);
assert.equal(tipos.id.toHexString(), '5e349915cebae490877d561d');
assert.equal(tipos.data.toISOString(), '2026-06-30T00:00:00.000Z');
assert.equal(tipos.longo.toString(), '9007199254740993');
assert.equal(tipos.inteiro.valueOf(), 42);
assert.equal(tipos.decimal.toString(), '1.25');
assert.equal(tipos.nome.pattern, '^sa[ií]da');
assert.equal(tipos.nome.options, 'i');
assert.equal(tipos.minimo._bsontype, 'MinKey');
assert.equal(tipos.maximo._bsontype, 'MaxKey');
assert.deepEqual(Object.keys(tipos.ordem), ['z', 'a']);
const original = '{"n":{"$numberLong":"9007199254740993"},"ordem":{"z":1,"a":2}}';
assert.equal(prepararFiltroMongo(original), original);
assert.equal(prepararFiltroMongo('  '), '{}');
for (const invalido of ['[]', 'null', '42', '{ x: }', '{ x: process.exit() }', '{ x: (() => 1)() }']) {
  assert.throws(() => prepararFiltroMongo(invalido), invalido);
}
console.log('Filtros do Compass: exemplo relatado, tipos BSON, ordem, Extended JSON e entradas inválidas verificados.');

const { prepararOrdenacaoMongo } = await import('../src/filtro-mongo.ts');
assert.equal(prepararOrdenacaoMongo('{Created: -1, "LogBody.request": 1}'), '{"Created":-1,"LogBody.request":1}');
assert.equal(prepararOrdenacaoMongo(''), '{}');
for (const texto of ['[]', '{Created: 0}', '{Created: "1"}', '{Created: {$meta: "textScore"}}', '{"": 1}']) {
  assert.throws(() => prepararOrdenacaoMongo(texto));
}
console.log('Ordenação: notação Compass, prioridade de campos, direções e entradas inválidas verificadas.');
