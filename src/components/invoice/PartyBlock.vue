<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright (C) 2026 Alexander Graef -->

<script setup lang="ts">
import { computed } from 'vue'
import type { Party } from '../../core/invoice/model.ts'
import type { PartyRole } from '../../view/invoice-fields.ts'
import { format, presenter } from '../../view/index.ts'
import FieldList from './FieldList.vue'
import TermBadge from './TermBadge.vue'

// One party of the invoice: its name and address as on a letterhead, the rest as named values.
const props = defineProps<{
	title: string
	party: Party
	role: PartyRole
}>()

const addressLines = computed(() => (props.party.address ? format.addressLines(props.party.address) : []))
const fields = computed(() => presenter.partyFields(props.party, props.role))
</script>

<template>
	<section class="party">
		<h4 class="party-role">{{ title }}</h4>
		<p class="party-name">
			{{ party.name ?? party.tradingName }}<TermBadge :term="presenter.partyTerm(role, 'name')" />
		</p>
		<address v-if="addressLines.length > 0" class="party-address">
			<template v-for="(line, index) in addressLines" :key="index">{{ line }}<br /></template>
			<TermBadge :term="presenter.partyTerm(role, 'address')" />
		</address>
		<FieldList v-if="fields.length > 0" class="fields-compact" :fields="fields" />
	</section>
</template>
