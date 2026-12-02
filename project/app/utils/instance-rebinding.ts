type JsonRecord = Record<string, unknown>;

const asRecord = (value: unknown): JsonRecord | null => (
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null
);

function getProperties(schema: unknown): JsonRecord {
  const record = asRecord(schema);
  return asRecord(record?.properties) ?? {};
}

function pruneRemovedJsonProperties(
  previousSchema: unknown,
  nextSchema: unknown,
  instance: unknown,
): unknown {
  const value = asRecord(instance);
  if (!value) {
    if (Array.isArray(instance)) {
      const previousItems = asRecord(previousSchema)?.items;
      const nextItems = asRecord(nextSchema)?.items;
      if (!previousItems || !nextItems) return instance;
      return instance.map((item) => pruneRemovedJsonProperties(previousItems, nextItems, item));
    }
    return instance;
  }

  const previousProperties = getProperties(previousSchema);
  const nextProperties = getProperties(nextSchema);
  let changed = false;
  const result: JsonRecord = { ...value };

  for (const propertyName of Object.keys(previousProperties)) {
    if (!(propertyName in nextProperties) && propertyName in result) {
      delete result[propertyName];
      changed = true;
    }
  }

  for (const [propertyName, previousPropertySchema] of Object.entries(previousProperties)) {
    if (!(propertyName in nextProperties) || !(propertyName in result)) continue;
    const nextValue = pruneRemovedJsonProperties(
      previousPropertySchema,
      nextProperties[propertyName],
      result[propertyName],
    );
    if (nextValue !== result[propertyName]) {
      result[propertyName] = nextValue;
      changed = true;
    }
  }

  return changed ? result : instance;
}

export function removeDeletedJsonSchemaValues(
  previousSchema: unknown,
  nextSchema: unknown,
  instance: unknown,
): unknown {
  return pruneRemovedJsonProperties(previousSchema, nextSchema, instance);
}

export function renameJsonInstancePropertyAtSchemaPath(
  instance: unknown,
  schemaPath: string[],
  oldName: string,
  newName: string,
): unknown {
  const instancePath: Array<{ kind: 'property'; name: string } | { kind: 'items' }> = [];
  for (let index = 0; index < schemaPath.length; index += 1) {
    const segment = schemaPath[index];
    if (segment === 'properties' && schemaPath[index + 1] !== undefined) {
      instancePath.push({ kind: 'property', name: schemaPath[index + 1] });
      index += 1;
    } else if (segment === 'items') {
      instancePath.push({ kind: 'items' });
    } else if (segment === 'oneOf' || segment === 'anyOf' || segment === 'allOf' || segment === 'oneOnly') {
      index += 1;
    }
  }

  const renameAtPath = (value: unknown, pathIndex: number): unknown => {
    if (pathIndex === instancePath.length) {
      const record = asRecord(value);
      if (!record || !(oldName in record)) return value;
      const renamed: JsonRecord = { ...record, [newName]: record[oldName] };
      delete renamed[oldName];
      return renamed;
    }

    const step = instancePath[pathIndex];
    if (step.kind === 'items') {
      if (!Array.isArray(value)) return value;
      const renamed = value.map((item) => renameAtPath(item, pathIndex + 1));
      return renamed.some((item, index) => item !== value[index]) ? renamed : value;
    }

    const record = asRecord(value);
    if (!record || !(step.name in record)) return value;
    const renamedChild = renameAtPath(record[step.name], pathIndex + 1);
    if (renamedChild === record[step.name]) return value;
    return { ...record, [step.name]: renamedChild };
  };

  return renameAtPath(instance, 0);
}

function getXsdRoot(schema: unknown): JsonRecord | null {
  const record = asRecord(schema);
  return asRecord(record?.['xs:schema'])
    ?? asRecord(record?.['xsd:schema'])
    ?? asRecord(record?.schema)
    ?? record;
}

function normalizeXmlName(name: string): string {
  return name.replace(/^.*:/, '');
}

interface XsdDeclaration {
  name: string;
  path: string;
  collectionPath: string;
  collectionSize: number;
}

function collectXsdDeclarations(schema: unknown, declarationKind: 'element' | 'attribute'): XsdDeclaration[] {
  const declarationsFound: XsdDeclaration[] = [];
  const visited = new Set<object>();

  const visit = (value: unknown, path: string[] = []) => {
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);

    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, [...path, String(index)]));
      return;
    }

    const record = value as JsonRecord;
    for (const [key, child] of Object.entries(record)) {
      if (normalizeXmlName(key) === declarationKind) {
        const declarations = Array.isArray(child) ? child : [child];
        declarations.forEach((declaration, index) => {
          const declarationRecord = asRecord(declaration);
          const attributes = asRecord(declarationRecord?.['@attributes']) ?? declarationRecord;
          const declaredName = attributes?.name ?? attributes?.ref;
          if (typeof declaredName === 'string' && declaredName.trim()) {
            declarationsFound.push({
              name: normalizeXmlName(declaredName.trim()),
              path: [...path, key, ...(Array.isArray(child) ? [String(index)] : [])].join('/'),
              collectionPath: [...path, key].join('/'),
              collectionSize: declarations.length,
            });
          }
        });
      }
      visit(child, [...path, key]);
    }
  };

  visit(getXsdRoot(schema));
  return declarationsFound;
}

function getRenamedXsdDeclarations(
  previous: XsdDeclaration[],
  next: XsdDeclaration[],
): { renames: Map<string, string>; removed: Set<string> } {
  const previousNames = new Set(previous.map((declaration) => declaration.name));
  const nextNames = new Set(next.map((declaration) => declaration.name));
  const removed = new Set([...previousNames].filter((name) => !nextNames.has(name)));
  const added = new Set([...nextNames].filter((name) => !previousNames.has(name)));
  const renames = new Map<string, string>();

  for (const oldName of removed) {
    const oldMatches = previous.filter((declaration) => declaration.name === oldName);
    if (oldMatches.length !== 1) continue;
    const oldDeclaration = oldMatches[0];
    const newMatches = next.filter((declaration) => (
      added.has(declaration.name)
      && declaration.path === oldDeclaration.path
      && declaration.collectionPath === oldDeclaration.collectionPath
      && declaration.collectionSize === oldDeclaration.collectionSize
    ));
    if (newMatches.length === 1) {
      renames.set(oldName, newMatches[0].name);
      removed.delete(oldName);
    }
  }

  return { renames, removed };
}

function renameQualifiedXmlName(name: string, renames: ReadonlyMap<string, string>): string {
  const renamedLocalName = renames.get(normalizeXmlName(name));
  if (!renamedLocalName) return name;
  const colonIndex = name.lastIndexOf(':');
  return colonIndex >= 0 ? `${name.slice(0, colonIndex + 1)}${renamedLocalName}` : renamedLocalName;
}

function renameXsdInstanceNames(
  instance: unknown,
  elementRenames: ReadonlyMap<string, string>,
  attributeRenames: ReadonlyMap<string, string>,
): unknown {
  if (Array.isArray(instance)) {
    const renamed = instance.map((item) => renameXsdInstanceNames(item, elementRenames, attributeRenames));
    return renamed.some((item, index) => item !== instance[index]) ? renamed : instance;
  }

  const record = asRecord(instance);
  if (!record) return instance;

  let changed = false;
  const renamed: JsonRecord = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === '__childrenInOrder') continue;

    if (key === '@attributes') {
      const attributes = asRecord(value);
      if (!attributes) {
        renamed[key] = value;
        continue;
      }

      const renamedAttributes: JsonRecord = {};
      for (const [attributeName, attributeValue] of Object.entries(attributes)) {
        const nextName = renameQualifiedXmlName(attributeName, attributeRenames);
        const targetName = nextName !== attributeName && nextName in attributes
          ? attributeName
          : nextName;
        renamedAttributes[targetName] = attributeValue;
        changed ||= targetName !== attributeName;
      }
      renamed[key] = changed ? renamedAttributes : value;
      continue;
    }

    const isAttribute = key.startsWith('@');
    const nextKey = isAttribute
      ? `@${renameQualifiedXmlName(key.slice(1), attributeRenames)}`
      : key.startsWith('_') || key.startsWith('#')
        ? key
        : renameQualifiedXmlName(key, elementRenames);
    const targetKey = nextKey !== key && nextKey in record ? key : nextKey;
    const nextValue = renameXsdInstanceNames(value, elementRenames, attributeRenames);
    renamed[targetKey] = nextValue;
    changed ||= targetKey !== key || nextValue !== value;
  }

  if (Array.isArray(record.__childrenInOrder)) {
    const occurrences = new Map<string, number>();
    const orderedChildren = (record.__childrenInOrder as unknown[]).flatMap((entry) => {
      const orderEntry = asRecord(entry);
      if (!orderEntry || typeof orderEntry.tagName !== 'string') return [];
      const tagName = renameQualifiedXmlName(orderEntry.tagName, elementRenames);
      const index = occurrences.get(tagName) ?? 0;
      occurrences.set(tagName, index + 1);
      const current = renamed[tagName];
      const childValue = Array.isArray(current)
        ? current[index]
        : index === 0 ? current : undefined;
      if (childValue === undefined) return [];
      if (tagName === orderEntry.tagName && childValue === orderEntry.value) return [orderEntry];
      changed = true;
      return [{ ...orderEntry, tagName, value: childValue }];
    });
    if (orderedChildren.length !== record.__childrenInOrder.length) changed = true;
    if (changed) renamed.__childrenInOrder = orderedChildren;
    else renamed.__childrenInOrder = record.__childrenInOrder;
  }

  return changed ? renamed : instance;
}

function getXmlRootWrapperKey(instance: unknown): string | null {
  const record = asRecord(instance);
  if (!record) return null;
  const dataKeys = Object.keys(record).filter((key) => (
    !key.startsWith('@') && !key.startsWith('_') && !key.startsWith('#') && !key.startsWith('__')
  ));
  return dataKeys.length === 1 ? dataKeys[0] : null;
}

function pruneRemovedXmlDeclarations(
  instance: unknown,
  removedElements: ReadonlySet<string>,
  removedAttributes: ReadonlySet<string>,
  rootWrapperKey: string | null,
  isRoot = true,
): unknown {
  if (Array.isArray(instance)) {
    let changed = false;
    const next = instance.map((item) => {
      const updated = pruneRemovedXmlDeclarations(item, removedElements, removedAttributes, rootWrapperKey, false);
      changed ||= updated !== item;
      return updated;
    });
    return changed ? next : instance;
  }

  const record = asRecord(instance);
  if (!record) return instance;

  let changed = false;
  const next: JsonRecord = { ...record };

  const attributeMap = asRecord(record['@attributes']);
  if (attributeMap) {
    const nextAttributes = { ...attributeMap };
    let attributesChanged = false;
    for (const name of Object.keys(nextAttributes)) {
      if (removedAttributes.has(normalizeXmlName(name))) {
        delete nextAttributes[name];
        attributesChanged = true;
      }
    }
    if (attributesChanged) {
      next['@attributes'] = nextAttributes;
      changed = true;
    }
  }

  for (const key of Object.keys(next)) {
    if (key === '@attributes' || key === '__childrenInOrder') continue;
    if (key.startsWith('@')) {
      if (removedAttributes.has(normalizeXmlName(key.slice(1)))) {
        delete next[key];
        changed = true;
      }
      continue;
    }
    if (key.startsWith('_') || key.startsWith('#')) continue;
    if (isRoot && key === rootWrapperKey) {
      const updated = pruneRemovedXmlDeclarations(next[key], removedElements, removedAttributes, rootWrapperKey, false);
      if (updated !== next[key]) {
        next[key] = updated;
        changed = true;
      }
      continue;
    }
    if (removedElements.has(normalizeXmlName(key))) {
      delete next[key];
      changed = true;
      continue;
    }
    const updated = pruneRemovedXmlDeclarations(next[key], removedElements, removedAttributes, rootWrapperKey, false);
    if (updated !== next[key]) {
      next[key] = updated;
      changed = true;
    }
  }

  if (Array.isArray(next.__childrenInOrder)) {
    const previousOrder = next.__childrenInOrder as unknown[];
    const occurrences = new Map<string, number>();
    const orderedChildren = previousOrder.flatMap((entry) => {
      const orderEntry = asRecord(entry);
      const tagName = typeof orderEntry?.tagName === 'string' ? orderEntry.tagName : '';
      if (!orderEntry || !tagName || removedElements.has(normalizeXmlName(tagName))) return [];
      const index = occurrences.get(tagName) ?? 0;
      occurrences.set(tagName, index + 1);
      const current = next[tagName];
      const childValue = Array.isArray(current)
        ? current[index]
        : index === 0 ? current : undefined;
      if (childValue === undefined) return [];
      return [childValue === orderEntry.value ? orderEntry : { ...orderEntry, value: childValue }];
    });
    if (orderedChildren.length !== previousOrder.length
      || orderedChildren.some((entry, index) => entry !== previousOrder[index])) {
      next.__childrenInOrder = orderedChildren;
      changed = true;
    }
  }

  return changed ? next : instance;
}

export function removeDeletedXsdSchemaValues(
  previousSchema: unknown,
  nextSchema: unknown,
  instance: unknown,
): unknown {
  const { renames: elementRenames, removed: removedElements } = getRenamedXsdDeclarations(
    collectXsdDeclarations(previousSchema, 'element'),
    collectXsdDeclarations(nextSchema, 'element'),
  );
  const { renames: attributeRenames, removed: removedAttributes } = getRenamedXsdDeclarations(
    collectXsdDeclarations(previousSchema, 'attribute'),
    collectXsdDeclarations(nextSchema, 'attribute'),
  );
  const reboundInstance = renameXsdInstanceNames(instance, elementRenames, attributeRenames);
  if (removedElements.size === 0 && removedAttributes.size === 0) return reboundInstance;

  return pruneRemovedXmlDeclarations(
    reboundInstance,
    removedElements,
    removedAttributes,
    getXmlRootWrapperKey(reboundInstance),
  );
}
