import { writeDatasetJson as writeDataset } from "./dataset-json-writer.mjs";
import { readDatasetJson as readDataset } from "./dataset-json-stream.mjs";

const datasetPath = process.argv[2];

if (!datasetPath) {
  throw new Error("Usage: build-resource-index.mjs <recipes.json|recipes.json.gz>");
}

const dataset = await readDataset(datasetPath);
const oreDictionaryNamesById = invertOreDictionary(dataset.oreDictionary);
dataset.resources = (dataset.resources ?? []).map((resource) =>
  withOreDictionaryMembership(resource, oreDictionaryNamesById),
);
dataset.resourceIndex = buildResourceIndex(dataset, oreDictionaryNamesById);
await writeDataset(datasetPath, dataset);

console.log(`Wrote resourceIndex with ${dataset.resourceIndex.length} resources.`);

/** 根矿辞记录真实物品成员；名称仅用于检索，不扩展配方槽位可接受的替代物。 */
function invertOreDictionary(oreDictionary = {}) {
  const namesById = new Map();
  for (const [name, ids] of Object.entries(oreDictionary)) {
    for (const id of ids) {
      const names = namesById.get(id) ?? new Set();
      names.add(name);
      namesById.set(id, names);
    }
  }
  return namesById;
}

function unionOreDictionaryNames(...groups) {
  const names = [...new Set(groups.flatMap((group) => group ?? []))];
  return names.length ? names : undefined;
}

function withOreDictionaryMembership(resource, namesById) {
  if (resource.kind !== "item" || /^(?:oredict|choice):/.test(resource.id)) return resource;
  const names = namesById.get(resource.id);
  return names
    ? { ...resource, oreDictionary: unionOreDictionaryNames(resource.oreDictionary, [...names]) }
    : resource;
}

function buildResourceIndex(dataset, oreDictionaryNamesById) {
  const resourcesByKey = new Map(
    (dataset.resources ?? []).map((resource) => [resourceKey(resource), resource]),
  );
  const index = new Map();

  for (const recipe of dataset.recipes ?? []) {
    for (const recipeResource of [...(recipe.inputs ?? []), ...(recipe.outputs ?? [])]) {
      const resource = withOreDictionaryMembership(recipeResource, oreDictionaryNamesById);
      const key = resourceKey(resource);
      const existing = index.get(key);
      if (existing) {
        existing.recipeCount += 1;
        mergeResourceIcon(existing, resource, resourcesByKey.get(key));
        continue;
      }

      const indexed = resourcesByKey.get(key);
      index.set(key, {
        kind: resource.kind,
        id: resource.id,
        displayName: resource.displayName ?? indexed?.displayName,
        localizedNames: indexed?.localizedNames ?? resource.localizedNames,
        searchAliases: indexed?.searchAliases ?? resource.searchAliases,
        iconPath: currentIconPath(resource.iconPath, indexed?.iconPath),
        iconAtlas: indexed?.iconAtlas ?? resource.iconAtlas,
        dominantColor:
          indexed?.dominantColor ??
          resource.dominantColor ??
          indexed?.iconAtlas?.dominantColor ??
          resource.iconAtlas?.dominantColor,
        recipeCount: 1,
        tooltip: resource.tooltip ?? indexed?.tooltip,
        oreDictionary: unionOreDictionaryNames(indexed?.oreDictionary, resource.oreDictionary),
        alternatives: itemLevelAlternatives(indexed),
      });
    }
  }

  return [...index.values()].sort((left, right) => right.recipeCount - left.recipeCount);
}

function mergeResourceIcon(target, resource, indexed) {
  if (!target.displayName) {
    target.displayName = resource.displayName ?? indexed?.displayName;
  }
  if (!target.iconPath) {
    target.iconPath = currentIconPath(resource.iconPath, indexed?.iconPath);
  }
  if (!target.iconAtlas) {
    target.iconAtlas = indexed?.iconAtlas ?? resource.iconAtlas;
  }
  if (!target.dominantColor) {
    target.dominantColor =
      indexed?.dominantColor ??
      resource.dominantColor ??
      indexed?.iconAtlas?.dominantColor ??
      resource.iconAtlas?.dominantColor;
  }
  target.oreDictionary = unionOreDictionaryNames(target.oreDictionary, indexed?.oreDictionary, resource.oreDictionary);
  if (!target.tooltip) {
    target.tooltip = resource.tooltip ?? indexed?.tooltip;
  }
  if (!target.alternatives) {
    target.alternatives = itemLevelAlternatives(indexed);
  }
}

// The index entry is the resource itself, shared by every recipe that names it,
// so it takes only the catalog's item-level choices (an ore dictionary group's
// members). Alternatives on a recipe's input are what that one SLOT accepts and
// stay on that recipe: the Fertilizer recipe's Water slot also takes Distilled
// Water, and copying that onto Water offered Distilled Water in every Water
// slot the server hydrates, the Distillery's own Water to Distilled Water
// recipe included.
function itemLevelAlternatives(indexed) {
  return indexed?.alternatives;
}

function currentIconPath(resourceIconPath, indexedIconPath) {
  if (isLegacyRenderedIconPath(resourceIconPath)) {
    return indexedIconPath;
  }

  return indexedIconPath ?? resourceIconPath;
}

function isLegacyRenderedIconPath(iconPath) {
  return typeof iconPath === "string" && iconPath.includes("/textures/rendered/");
}

function resourceKey(resource) {
  return `${resource.kind}:${resource.id}`;
}
