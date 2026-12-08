<script>
  // Stand-in for PhylogeneticTreeViewer: phylotree needs real SVG layout, which jsdom lacks.
  export let data = null;
  export let treeIndex = 0;
  const keys = Object.keys(data?.input?.trees || {});
</script>

<div data-testid="tree-viewer" data-tree={keys[treeIndex]}>{data?.input?.trees?.[keys[treeIndex]] ?? ''}</div>
