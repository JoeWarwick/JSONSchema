import { describe, it } from 'node:test';
import { assertContains, assertEqual, assertLength, objectContaining } from '~/test/node-test-helpers';
import fs from 'node:fs';
import path from 'node:path';
import { parseDbContextFiles } from './csharp-dbcontext-parser';
import { erdModelToGraph, hasMinimumErdTableGap } from './erd-graph';
import type { ErdSourceFile } from '../types/erd';

function fixtureModel() {
  const directory = path.join(process.cwd(), 'app', 'test-fixtures', 'erd');
  const files: ErdSourceFile[] = fs.readdirSync(directory)
    .filter((name) => name.endsWith('.cs'))
    .sort()
    .map((name) => ({ name, content: fs.readFileSync(path.join(directory, name), 'utf8') }));
  return parseDbContextFiles(files);
}

describe('erdModelToGraph', () => {
  it('creates a laid-out table node for every entity', () => {
    const graph = erdModelToGraph(fixtureModel());
    assertLength(graph.nodes, 7, false);
    assertContains(graph.nodes.map((node) => node.id), 'Enrollment');
    assertEqual(graph.nodes.every((node) => Number.isFinite(node.position.x) && Number.isFinite(node.position.y)), true, false, false);
  });

  it('keeps at least 10px of clearance between generated table boxes', () => {
    const graph = erdModelToGraph(fixtureModel());
    assertEqual(hasMinimumErdTableGap(graph.nodes), true, false, false);
  });

  it('creates directed relationship edges with cardinality labels', () => {
    const graph = erdModelToGraph(fixtureModel());
    const enrollmentCourse = graph.edges.find((edge) => edge.id.startsWith('Enrollment->Course:'));
    assertEqual(enrollmentCourse, objectContaining({ source: 'Enrollment', target: 'Course', label: '* : 1' }), true, false);
    assertEqual(enrollmentCourse?.data?.relationship.foreignKeyColumns, ['CourseID'], true, false);
  });

  it('attaches relationship edges to the nearest sides of each table', () => {
    const graph = erdModelToGraph(fixtureModel());
    const enrollmentCourse = graph.edges.find((edge) => edge.id.startsWith('Enrollment->Course:'));
    assertEqual(enrollmentCourse, objectContaining({ sourcePosition: 'left', targetPosition: 'right' }), true, false);
    assertEqual(enrollmentCourse, objectContaining({ sourceHandle: 'source-left', targetHandle: 'target-right' }), true, false);
  });

  it('prunes edges whose endpoints are missing from the graph', () => {
    const graph = erdModelToGraph({
      tables: [
        {
          id: 'Book',
          name: 'Book',
          clrName: 'Book',
          columns: [{ name: 'ID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false }],
          navigations: [],
        },
      ],
      relationships: [
        {
          id: 'Book->Course:CourseID',
          dependentTable: 'Book',
          principalTable: 'Course',
          foreignKeyColumns: ['CourseID'],
          principalCardinality: 'one',
          dependentCardinality: 'many',
          explicit: true,
        },
      ],
      sourceFiles: [],
      diagnostics: [],
    });

    assertLength(graph.edges, 0, false);
  });
});
