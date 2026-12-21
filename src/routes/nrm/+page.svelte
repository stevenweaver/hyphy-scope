<script lang="ts">
  import { NrmVisualization } from '$lib';
  import primatesRaw from '../../test/fixtures/nrm-primates.NRM.json?raw';
  import plasmodiumRaw from '../../data/nrm_test_data.json?raw';
  import { page } from '$app/stores';

  const primates = JSON.parse(primatesRaw);
  const plasmodium = JSON.parse(plasmodiumRaw);
  $: data = $page.url.searchParams.get('set') === 'plasmodium' ? plasmodium : primates;
</script>

<svelte:head>
  <title>NRM - HyPhy Scope</title>
</svelte:head>

<NrmVisualization {data} />
