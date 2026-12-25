<!--
  Money settings. Owned by workstream D: add controls here as the feature lands
  (new keys go in lib/notes/settings/money.ts, new copy in the team's i18n module).
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.money)
  const uid = $props.id()
</script>

<SettingsSection
  title={messages["settings.nav.money"]}
  description={messages["settings.money.desc"]}
  note={messages["settings.moreSoon"]}
  {messages}
  {draft}
  onSave={() => void draft.save((money) => onSave({ money }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingField
      label={messages["settings.money.defaultCurrency"]}
      hint={messages["settings.money.defaultCurrency.hint"]}
      for="{uid}-currency"
    >
      <input
        id="{uid}-currency"
        type="text"
        class="money-currency"
        maxlength="3"
        pattern={"[A-Za-z]{3}"}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        value={draft.value.defaultCurrency}
        oninput={(event) => {
          draft.value.defaultCurrency = event.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, "")
        }}
      />
    </SettingField>
  </div>
</SettingsSection>

<style>
  .money-currency {
    width: 6rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
</style>
