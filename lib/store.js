import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export class DefinitionStore {
  constructor(file, initial, validate) { this.file = file; this.initial = initial; this.validate = validate; }
  read() {
    if (!existsSync(this.file)) return { revision: 0, definitions: structuredClone(Array.isArray(this.initial) ? this.initial : [this.initial]) };
    const data = JSON.parse(readFileSync(this.file, 'utf8'));
    if (!Number.isInteger(data.revision) || !Array.isArray(data.definitions)) throw new Error('Catálogo Both inválido.');
    // Built-in examples are available to old catalogs without overwriting saved definitions.
    for (const definition of Array.isArray(this.initial) ? this.initial : []) {
      if (!data.definitions.some(item => item.id === definition.id)) data.definitions.push(structuredClone(definition));
    }
    return data;
  }
  save(value, revision) {
    const definition = this.validate(value), data = this.read();
    if (revision !== data.revision) { const error = new Error('O catálogo mudou. Recarregue antes de salvar.'); error.status = 409; throw error; }
    const index = data.definitions.findIndex(item => item.id === definition.id);
    if (index < 0) { if (data.definitions.length >= 100) throw new Error('Limite de 100 comportamentos.'); data.definitions.push(definition); }
    else data.definitions[index] = definition;
    data.revision++;
    mkdirSync(dirname(this.file), { recursive: true });
    const temp = `${this.file}.${randomUUID()}.tmp`;
    writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    renameSync(temp, this.file);
    return data;
  }
}
