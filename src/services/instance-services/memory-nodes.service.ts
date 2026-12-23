import { equalLowerStrings } from "ag-utils-lib";
import { MemoryNode } from "../../classes";
import { writeFileSync } from "fs";
import { some } from "lodash";
import { MEMORY_NODES_FILE_NAME } from "../../constants/files.constant";
import { CARDS_API_SERVICE, MEMORY_NODES_API_SERVICE, META_SERVICE } from "../contianer";

export class MemoryNodesService {

  async nodeExists(id: number): Promise<boolean> {
    const node = await MEMORY_NODES_API_SERVICE.getItem(id);
    return node !== null;
  }

  /**
   *
   * @param name
   * @param parents
   */
  async addNewMemoryNodeWithNameAndParents(name: string, parents: MemoryNode[]): Promise<void> {
    const newNodeId = await META_SERVICE.getNextMemoryNodeId();
    const newNode =
      new MemoryNode(newNodeId, name, [], parents.map(p => p._id), [], [], [], []);
    await MEMORY_NODES_API_SERVICE.addItem(newNode);
    parents[0].children.push(newNodeId);
    await parents[0].save();
  }

  /**
   *
   */
  async isAliasUsed(aliasToCheck: string): Promise<boolean> {
    const nodes = await MEMORY_NODES_API_SERVICE.getAllItems();
    return some(nodes, node => some(node.aliases,
      alias => equalLowerStrings(alias, aliasToCheck)));
  }

  /**
   * Находит вершину по синониму
   * @param alias
   */
  async getMemoryNodeByAlias(alias: string): Promise<MemoryNode | null> {
    const nodes = await MEMORY_NODES_API_SERVICE.getAllItems();
    const node = nodes.find(n => n.aliases.includes(alias));
    return node ?? null;
  }

  /**
   * Deletes each node, every descendant, and every card stored in that tree.
   * Surviving parents lose the deleted ids from their children and card lists.
   */
  async deleteNodesWithDescendants(rootIds: number[]): Promise<{ deletedNodes: number; deletedCards: number }> {
    const nodes = await this.collectSubtree(rootIds);
    const nodeIds = new Set(nodes.map(node => node._id));
    const cardIds = new Set<number>();
    for (const node of nodes) {
      for (const cardId of node.cards ?? []) {
        cardIds.add(cardId);
      }
      for (const group of node.groups ?? []) {
        for (const cardId of group.cards ?? []) {
          cardIds.add(cardId);
        }
      }
      for (const priority of node.priorities ?? []) {
        for (const cardId of priority.cards ?? []) {
          cardIds.add(cardId);
        }
      }
    }

    const cards = cardIds.size === 0 ? [] : await CARDS_API_SERVICE.getItems([...cardIds]);
    for (const card of cards) {
      await CARDS_API_SERVICE.deleteItem(card);
      const parents = await MEMORY_NODES_API_SERVICE.getItems(card.parentNodes ?? []);
      for (const parent of parents) {
        if (nodeIds.has(parent._id)) {
          continue;
        }
        parent.cards = (parent.cards ?? []).filter(id => id !== card._id);
        (parent.groups ?? []).forEach(group => {
          group.cards = (group.cards ?? []).filter(id => id !== card._id);
        });
        (parent.priorities ?? []).forEach(priority => {
          priority.cards = (priority.cards ?? []).filter(id => id !== card._id);
        });
        await parent.save();
      }
    }

    for (const node of nodes) {
      const parents = await MEMORY_NODES_API_SERVICE.getItems(node.parents ?? []);
      for (const parent of parents) {
        if (nodeIds.has(parent._id)) {
          continue;
        }
        parent.children = (parent.children ?? []).filter(id => id !== node._id);
        await parent.save();
      }
    }

    for (const node of nodes) {
      await MEMORY_NODES_API_SERVICE.deleteItem(node);
    }

    return { deletedNodes: nodes.length, deletedCards: cards.length };
  }

  private async collectSubtree(rootIds: number[]): Promise<MemoryNode[]> {
    const seen = new Set<number>();
    const nodes: MemoryNode[] = [];
    const queue = [...rootIds];
    while (queue.length > 0) {
      const id = queue.shift();
      if (id === undefined || seen.has(id)) {
        continue;
      }
      seen.add(id);
      const node = await MEMORY_NODES_API_SERVICE.getItem(id);
      if (!node) {
        continue;
      }
      nodes.push(node);
      for (const childId of node.children ?? []) {
        queue.push(childId);
      }
    }
    return nodes;
  }

  // getNextMemoryNodeId(): number {
  //   const meta = getJSONFileContent(META_FILE);
  //   const id = ++meta.memoryNodeId;
  //   writeFileContent(META_FILE, meta);
  //   return id;
  // }

  // private saveAllMemoryNodes(nodes: MemoryNode[]) {
  //   writeFileSync(MEMORY_NODES_FILE_NAME, JSON.stringify(nodes, null, '\t'));
  // }

}
