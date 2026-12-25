---
name: ext-international-invoice
description: Use when the user asks to fill in or issue a Brazilian invoice for exported services (nota fiscal internacional, nota de exportação de serviços) at Ext. Contabilidade, or wants a TechFX exchange rate or a foreign currency estimate for that invoice.
---

# International invoice at Ext. Contabilidade

Use Orca's browser and the current instructions of the `orca-cli` skill to examine the existing tab at `https://extcontabilidade.com.br/app/notas/emitir`. Keep the data already filled in, and confirm with the user any essential data that can't be determined safely. Don't automatically copy the client, period, activity, amounts or intermediary from a previous invoice. Respect the user's preference about the period and the reference to the client's invoice.

Check the service recipient (tomador), address, activity, currency, amounts, description and advanced options. The NIF (foreign tax ID) is optional in the form; if it is empty, tell the user that the form will state it is not required, and don't assume that the recipient has no NIF. The site presents the field in reais as the basis for the DAS (monthly tax) estimate. Don't make up tax data or turn an estimate into an amount actually invoiced or received.

## Exchange rate and conversion

- Prefer the original foreign currency amount from the matching documents or transactions. Several payments may have different rates; today's rate doesn't necessarily reconstruct those amounts.
- If the user asks for an estimate with TechFX, look up the current rate in their account at `https://app.techfx.com.br/` through Orca's browser. If needed, ask the user to log in; don't handle personal authentication. Identify the currency, date and time shown. Promotional examples and static simulator data don't prove a current rate.
- Calculate the foreign currency amount by dividing the amount in reais by the rate in BRL per unit of the currency. Distinguish the market rate from the net rate the client gets, and clarify whether costs should be included when that affects the result. If the net rate isn't available, don't assume it.
- Round the result to the precision the field accepts and report the rounding difference. Fill in the field in reais separately, with the amount the user confirmed. When presenting the result, label it as an estimate and record the rate and time; don't promise an exact conversion when rounding prevents it.

After filling in the form, check the amounts and summarize the relevant data. Issuing is a separate action from filling in: only issue the invoice when the user requests or authorizes it, respecting any confirmation the system requires. Report the actual result of the operation.
