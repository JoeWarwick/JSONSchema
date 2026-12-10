import { describe, it } from 'node:test';
import { arrayContaining, assertEqual, objectContaining, stringMatching } from '~/test/node-test-helpers';
import fs from 'node:fs';
import path from 'node:path';
import { parseDbContextFiles } from './csharp-dbcontext-parser';
import type { ErdSourceFile } from '../types/erd';

function fixtureFiles(): ErdSourceFile[] {
  const directory = path.join(process.cwd(), 'app', 'test-fixtures', 'erd');
  return fs.readdirSync(directory)
    .filter((name) => name.endsWith('.cs'))
    .sort()
    .map((name) => ({ name, content: fs.readFileSync(path.join(directory, name), 'utf8') }));
}

describe('parseDbContextFiles', () => {
  it('resolves Fluent relationships when only the DbContext file is supplied', () => {
    const files = fixtureFiles().filter((file) => file.name === 'SchoolContext.cs');
    const model = parseDbContextFiles(files);

    assertEqual(model.tables.map((table) => table.name), [
      'Course', 'CourseAssignment', 'Department', 'Enrollment', 'Instructor', 'OfficeAssignment', 'Student',
    ], true, false);
    assertEqual(model.relationships, arrayContaining([
      objectContaining({ dependentTable: 'OfficeAssignment', principalTable: 'Instructor', explicit: true }),
      objectContaining({ dependentTable: 'Department', principalTable: 'Instructor', explicit: true }),
    ]), true, false);
    assertEqual(model.diagnostics, [], true, false);
  });

  it('parses the school DbContext fixture into tables and columns', () => {
    const model = parseDbContextFiles(fixtureFiles());
    assertEqual(model.tables.map((table) => table.name), [
      'Course', 'CourseAssignment', 'Department', 'Enrollment', 'Instructor', 'OfficeAssignment', 'Student',
    ], true, false);

    const enrollment = model.tables.find((table) => table.name === 'Enrollment');
    assertEqual(enrollment?.columns, arrayContaining([
      objectContaining({ name: 'EnrollmentID', isPrimaryKey: true }),
      objectContaining({ name: 'CourseID', isForeignKey: true, foreignKeyTarget: 'Course' }),
      objectContaining({ name: 'StudentID', isForeignKey: true, foreignKeyTarget: 'Student' }),
    ]), true, false);
  });

  it('resolves Fluent relationships before convention inference', () => {
    const model = parseDbContextFiles(fixtureFiles());
    const office = model.relationships.find((relationship) => relationship.dependentTable === 'OfficeAssignment');
    assertEqual(office, objectContaining({
      principalTable: 'Instructor',
      foreignKeyColumns: ['InstructorID'],
      principalCardinality: 'one',
      dependentCardinality: 'one',
      explicit: true,
    }), true, false);

    const department = model.relationships.find((relationship) => relationship.dependentTable === 'Department');
    assertEqual(department, objectContaining({ principalTable: 'Instructor', explicit: true }), true, false);
  });

  it('discovers inferred one-to-many relationships and the join entity', () => {
    const model = parseDbContextFiles(fixtureFiles());
    assertEqual(model.relationships, arrayContaining([
      objectContaining({ dependentTable: 'Enrollment', principalTable: 'Course', dependentCardinality: 'many' }),
      objectContaining({ dependentTable: 'Enrollment', principalTable: 'Student', dependentCardinality: 'many' }),
      objectContaining({ dependentTable: 'CourseAssignment', principalTable: 'Course' }),
      objectContaining({ dependentTable: 'CourseAssignment', principalTable: 'Instructor' }),
      objectContaining({ dependentTable: 'Course', principalTable: 'Department' }),
    ]), true, false);
  });

  it('inherits base class members and infers collection-navigation relationships', () => {
    const model = parseDbContextFiles([
      {
        name: 'FeedModel.cs',
        content: `
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

public class Subscribable
{
    [Key]
    public int Id { get; set; }
}

public class FeedSet : Subscribable
{
    public List<Subscribable> Feeds { get; set; }
}
`,
      },
    ]);

    const feedSet = model.tables.find((table) => table.name === 'FeedSet');
    assertEqual(feedSet?.columns, arrayContaining([
      objectContaining({ name: 'Id', isPrimaryKey: true }),
    ]), true, false);
    assertEqual(model.relationships, arrayContaining([
      objectContaining({
        dependentTable: 'Subscribable',
        principalTable: 'FeedSet',
        foreignKeyColumns: ['FeedSetID'],
        dependentCardinality: 'many',
        explicit: false,
      }),
    ]), true, false);
    assertEqual(model.diagnostics, arrayContaining([
      objectContaining({
        severity: 'warning',
        message: stringMatching('Inferred relationship Subscribable -> FeedSet from navigation Feeds.'),
      }),
    ]), true, false);
  });

  it('defaults self-referential navigation names to parent and children when inferring relationships', () => {
    const model = parseDbContextFiles([
      {
        name: 'TreeNode.cs',
        content: `
using System.ComponentModel.DataAnnotations;

public class TreeNode
{
    [Key]
    public int Id { get; set; }

    public int? ParentId { get; set; }

    public TreeNode Parent { get; set; }
}
`,
      },
    ]);

    assertEqual(model.relationships, arrayContaining([
      objectContaining({
        dependentTable: 'TreeNode',
        principalTable: 'TreeNode',
        foreignKeyColumns: ['ParentId'],
        dependentNavigation: 'Parent',
        principalNavigation: 'Children',
        explicit: false,
      }),
    ]), true, false);
  });
});
