<!-- Shown in place of a view the offline copy does not contain. -->
<script lang="ts">
  import type { Messages } from "../../lib/i18n"

  interface Props {
    name: string
    messages: Messages
    onBack: () => void
  }

  const { name, messages, onBack }: Props = $props()
</script>

<section class="offline-view" data-offline-view>
  <h2>{messages["offline.view.title"].replace("{name}", name)}</h2>
  <p>{messages["offline.view.body"]}</p>
  <button type="button" class="offline-action" onclick={onBack}>
    {messages["offline.view.back"]}
  </button>
</section>

<style>
  .offline-view {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0.5rem;
    min-height: 50vh;
    padding: 2rem 1rem;
    text-align: center;
  }

  h2 {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 650;
  }

  p {
    max-width: 44ch;
    margin: 0 0 0.6rem;
    color: var(--color-secondary);
    line-height: 1.5;
  }
</style>
