import { describe, it } from 'node:test';
import { assertContains, assertEqual } from '~/test/node-test-helpers';
import fs from 'node:fs';
import path from 'node:path';
import { generateDbContextCSharp } from './csharp-dbcontext-generator';
import { parseDbContextFiles } from './csharp-dbcontext-parser';
import type { ErdSourceFile } from '../types/erd';

function fixtureModel() {
  const directory = path.join(process.cwd(), 'app', 'test-fixtures', 'erd');
  const files: ErdSourceFile[] = fs.readdirSync(directory)
    .filter((name) => name.endsWith('.cs'))
    .sort()
    .map((name) => ({ name, content: fs.readFileSync(path.join(directory, name), 'utf8') }));
  return parseDbContextFiles(files);
}

describe('generateDbContextCSharp', () => {
  it('generates entities, DbSets, and relationship configuration', () => {
    const source = generateDbContextCSharp(fixtureModel());
    assertContains(source, 'public class Student');
    assertContains(source, 'public int ID { get; set; }');
    assertContains(source, 'public DbSet<Enrollment> Enrollments');
    assertContains(source, 'modelBuilder.Entity<Enrollment>()');
    assertContains(source, 'HasForeignKey(item => new { CourseID });');
  });

  it('preserves relational structure through a generated-source parse', () => {
    const model = fixtureModel();
    const generated = generateDbContextCSharp(model);
    const reparsed = parseDbContextFiles([{ name: 'generated.cs', content: generated }]);
    assertEqual(reparsed.tables.map((table) => table.name), model.tables.map((table) => table.name), true, false);
    assertEqual(reparsed.relationships.map((relationship) => relationship.id), model.relationships.map((relationship) => relationship.id), true, false);
  });
});
