import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier === './filtro-mongo' ? './filtro-mongo.ts' : specifier, context);
}});
const { lerFiltroVisual: ler, escreverFiltroVisual: escrever } = await import('../src/filtro-visual-mongo.ts');
const { prepararFiltroMongo } = await import('../src/filtro-mongo.ts');
const original = `{ Created: { $gt: ISODate('2026-06-30') }, Processo: 'Processo-Exemplo', ChaveRastreio: { $in: ['RASTREIO-EXEMPLO-001'] } }`;
const visual = ler(original);
assert.equal(visual.condicoes.length, 3);
assert.equal(visual.condicoes[0].tipo, 'data');
assert.equal(visual.condicoes[1].valor, 'Processo-Exemplo');
assert.deepEqual(ler(escrever(visual)), visual);
visual.condicoes[1].valor = 'Outro';
assert.equal(ler(escrever(visual)).condicoes[1].valor, 'Outro');
for (const texto of [
  `{ $or: [{ a: { $gt: 1, $lt: 4 } }, { b: 'x' }] }`,
  `{ $and: [{ a: 1, b: 2 }, { $or: [{ c: 1 }, { c: 2 }] }] }`,
  `{ a: { $elemMatch: { x: 1, y: 2 } }, n: NumberLong('9007199254740993'), r: /abc/i }`,
]) {
  const modelo = ler(texto);
  const saida = escrever(modelo);
  assert.deepEqual(ler(saida), modelo);
}
assert.equal(ler(`{ $or: [{ a: { $gt: 1, $lt: 4 } }] }`).condicoes[0].expressao !== undefined, true);
const repetido = escrever({juncao:'$and',condicoes:[
  {campo:'a',operador:'$gt',tipo:'numero',valor:'1'},
  {campo:'a',operador:'$lt',tipo:'numero',valor:'5'},
]});
assert.equal(JSON.parse(repetido).$and.length, 2);
for (const [tipo,valor,operador] of [['data','errada','$eq'],['objectid','abc','$eq'],['numero','','$eq'],['texto','x','$in'],['texto','true','$exists']]) {
  assert.throws(()=>escrever({juncao:'$and',condicoes:[{campo:'a',tipo,valor,operador}]}));
}
assert.equal(escrever(ler('{}')), '{}');
assert.throws(()=>ler('{a:'));
assert.ok(prepararFiltroMongo(escrever(visual)));
console.log('Filtro visual: sincronização, datas, listas, BSON, campos repetidos, grupos complexos e validação passaram.');
