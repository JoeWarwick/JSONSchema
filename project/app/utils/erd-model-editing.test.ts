import { describe, it } from 'node:test';
import { arrayContaining, assertEqual, assertLength, assertPartial, objectContaining } from '~/test/node-test-helpers';
import { addErdRelationship, addErdTable, addErdTableColumn, deleteErdRelationship, deleteErdTable, deleteErdTableColumn, normalizeErdModel, relatedRelationships, renameErdTable, reorderErdTableColumns, updateErdRelationship, updateErdTableColumn } from './erd-model-editing';
import type { ErdModel } from '../types/erd';

function sampleModel(): ErdModel {
  return {
    tables: [
      {
        id: 'Department',
        name: 'Department',
        clrName: 'Department',
        columns: [
          { name: 'DepartmentID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false },
          { name: 'InstructorID', type: 'int', isNullable: true, isPrimaryKey: false, isForeignKey: true, foreignKeyTarget: 'Instructor' },
        ],
        navigations: [],
      },
      {
        id: 'Instructor',
        name: 'Instructor',
        clrName: 'Instructor',
        columns: [{ name: 'ID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false }],
        navigations: [],
      },
    ],
    relationships: [
      {
        id: 'Department->Instructor:InstructorID',
        dependentTable: 'Department',
        principalTable: 'Instructor',
        foreignKeyColumns: ['InstructorID'],
        principalCardinality: 'one',
        dependentCardinality: 'zero-or-one',
        explicit: true,
      },
    ],
    sourceFiles: [],
    diagnostics: [],
  };
}

function relationshipFreeModel(): ErdModel {
  return {
    tables: [
      {
        id: 'Department',
        name: 'Department',
        clrName: 'Department',
        columns: [
          { name: 'DepartmentID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false },
          { name: 'InstructorID', type: 'int', isNullable: true, isPrimaryKey: false, isForeignKey: false },
        ],
        navigations: [],
      },
      {
        id: 'Instructor',
        name: 'Instructor',
        clrName: 'Instructor',
        columns: [{ name: 'ID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false }],
        navigations: [],
      },
    ],
    relationships: [],
    sourceFiles: [],
    diagnostics: [],
  };
}

describe('erd-model-editing', () => {
  it('renames a table and keeps relationships and foreign keys aligned', () => {
    const model = renameErdTable(sampleModel(), 'Department', 'Faculty');
    assertEqual(model.tables.some((table) => table.id === 'Faculty'), true, false, false);
    assertEqual(model.relationships, arrayContaining([
      objectContaining({ dependentTable: 'Faculty', principalTable: 'Instructor', id: 'Faculty->Instructor:InstructorID' }),
    ]), true, false);
    assertPartial(model.tables.find((table) => table.id === 'Faculty')?.columns.find((column) => column.name === 'InstructorID'), { isForeignKey: true, foreignKeyTarget: 'Instructor' }, false);
  });

  it('updates relationship endpoints and re-syncs dependent foreign keys', () => {
    const model = updateErdRelationship(sampleModel(), 'Department->Instructor:InstructorID', (relationship) => ({
      ...relationship,
      principalTable: 'Department',
      foreignKeyColumns: ['DepartmentID'],
    }));
    assertEqual(model.relationships, arrayContaining([
      objectContaining({ principalTable: 'Department', dependentTable: 'Department', foreignKeyColumns: ['DepartmentID'], id: 'Department->Department:DepartmentID' }),
    ]), true, false);
    assertPartial(model.tables.find((table) => table.id === 'Department')?.columns.find((column) => column.name === 'DepartmentID'), { isForeignKey: true, foreignKeyTarget: 'Department' }, false);
  });

  it('renames a column and updates relationship foreign key columns', () => {
    const model = updateErdTableColumn(sampleModel(), 'Department', 'InstructorID', {
      name: 'AdvisorID',
      type: 'int',
      isNullable: true,
      isPrimaryKey: false,
      isForeignKey: true,
      foreignKeyTarget: 'Instructor',
    });

    assertEqual(model.relationships, arrayContaining([
      objectContaining({ foreignKeyColumns: ['AdvisorID'], id: 'Department->Instructor:AdvisorID' }),
    ]), true, false);
  });

  it('adds a new entity with a default primary key', () => {
    const { model, tableId } = addErdTable(sampleModel());

    assertEqual(tableId, 'NewEntity', false, false);
    assertEqual(model.tables.some((table) => table.id === 'NewEntity'), true, false, false);
    assertEqual(model.tables.find((table) => table.id === 'NewEntity')?.columns, [
      objectContaining({ name: 'ID', isPrimaryKey: true, isForeignKey: false }),
    ], true, false);
  });

  it('deletes an entity and removes relationships and node positions', () => {
    const model = deleteErdTable({
      ...sampleModel(),
      nodePositions: { Department: { x: 1, y: 2 }, Instructor: { x: 3, y: 4 } },
    }, 'Department');

    assertEqual(model.tables.some((table) => table.id === 'Department'), false, false, false);
    assertLength(model.relationships, 0, false);
    assertEqual(model.nodePositions, { Instructor: { x: 3, y: 4 } }, true, false);
  });

  it('adds a new property with a unique default name', () => {
    const model = addErdTableColumn(sampleModel(), 'Department');

    assertEqual(model.tables.find((table) => table.id === 'Department')?.columns.map((column) => column.name), [
      'DepartmentID',
      'InstructorID',
      'NewProperty',
    ], true, false);
  });

  it('deletes a property and removes relationships that depended on it', () => {
    const model = deleteErdTableColumn(sampleModel(), 'Department', 'InstructorID');

    assertEqual(model.tables.find((table) => table.id === 'Department')?.columns.some((column) => column.name === 'InstructorID'), false, false, false);
    assertLength(model.relationships, 0, false);
  });

  it('reorders properties within a table', () => {
    const model = reorderErdTableColumns(sampleModel(), 'Department', 'InstructorID', 'DepartmentID');

    assertEqual(model.tables.find((table) => table.id === 'Department')?.columns.map((column) => column.name), [
      'InstructorID',
      'DepartmentID',
    ], true, false);
  });

  it('adds a relationship and reuses an existing foreign key column when available', () => {
    const model = addErdRelationship(relationshipFreeModel(), 'Department', 'Instructor');

    assertEqual(model.relationships, arrayContaining([
      objectContaining({ dependentTable: 'Department', principalTable: 'Instructor', foreignKeyColumns: ['InstructorID'], id: 'Department->Instructor:InstructorID' }),
    ]), true, false);
    assertEqual(model.tables.find((table) => table.id === 'Department')?.columns.map((column) => column.name), [
      'DepartmentID',
      'InstructorID',
    ], true, false);
    assertEqual(model.tables.find((table) => table.id === 'Department')?.navigations, [
      objectContaining({ name: 'Instructor', targetTable: 'Instructor', cardinality: 'one' }),
    ], true, false);
    assertEqual(model.tables.find((table) => table.id === 'Instructor')?.navigations, [
      objectContaining({ name: 'Departments', targetTable: 'Department', cardinality: 'many' }),
    ], true, false);
  });

  it('names self-referential relationships parent and children by default', () => {
    const model = addErdRelationship({
      tables: [
        {
          id: 'Node',
          name: 'Node',
          clrName: 'Node',
          columns: [{ name: 'ID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false }],
          navigations: [],
        },
      ],
      relationships: [],
      sourceFiles: [],
      diagnostics: [],
    }, 'Node', 'Node');

    assertEqual(model.relationships, arrayContaining([
      objectContaining({
        dependentTable: 'Node',
        principalTable: 'Node',
        dependentNavigation: 'Parent',
        principalNavigation: 'Children',
      }),
    ]), true, false);
    assertEqual(model.tables.find((table) => table.id === 'Node')?.navigations, arrayContaining([
      objectContaining({ name: 'Parent', targetTable: 'Node', cardinality: 'one' }),
      objectContaining({ name: 'Children', targetTable: 'Node', cardinality: 'many' }),
    ]), true, false);
  });

  it('deletes a relationship by id', () => {
    const model = deleteErdRelationship(sampleModel(), 'Department->Instructor:InstructorID');

    assertLength(model.relationships, 0, false);
    assertLength(model.tables.find((table) => table.id === 'Department')?.navigations, 0, false);
    assertLength(model.tables.find((table) => table.id === 'Instructor')?.navigations, 0, false);
  });

  it('deletes an entity and removes navigations pointing at it', () => {
    const model = deleteErdTable({
      ...sampleModel(),
      tables: sampleModel().tables.map((table) => table.id === 'Instructor' ? {
        ...table,
        navigations: [{ name: 'Departments', targetTable: 'Department', cardinality: 'many' }],
      } : table),
    }, 'Instructor');

    assertEqual(model.tables.some((table) => table.id === 'Instructor'), false, false, false);
    assertLength(model.tables.find((table) => table.id === 'Department')?.navigations, 0, false);
  });

  it('finds relationships related to a table', () => {
    const model = normalizeErdModel(sampleModel());
    assertLength(relatedRelationships(model, 'Department'), 1, false);
  });

  it('infers missing relationships from foreign keys and navigations', () => {
    const model = normalizeErdModel({
      tables: [
        {
          id: 'Department',
          name: 'Department',
          clrName: 'Department',
          columns: [
            { name: 'DepartmentID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false },
            { name: 'InstructorID', type: 'int', isNullable: true, isPrimaryKey: false, isForeignKey: true, foreignKeyTarget: 'Instructor' },
          ],
          navigations: [{ name: 'Instructor', targetTable: 'Instructor', cardinality: 'one' }],
        },
        {
          id: 'Instructor',
          name: 'Instructor',
          clrName: 'Instructor',
          columns: [{ name: 'ID', type: 'int', isNullable: false, isPrimaryKey: true, isForeignKey: false }],
          navigations: [{ name: 'Departments', targetTable: 'Department', cardinality: 'many' }],
        },
      ],
      relationships: [],
      sourceFiles: [],
      diagnostics: [],
    });

    assertEqual(model.relationships, arrayContaining([
      objectContaining({
        dependentTable: 'Department',
        principalTable: 'Instructor',
        foreignKeyColumns: ['InstructorID'],
        dependentNavigation: 'Instructor',
        principalNavigation: 'Departments',
        explicit: false,
      }),
    ]), true, false);
  });
});