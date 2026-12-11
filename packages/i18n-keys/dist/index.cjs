
//#region src/index.ts
/**
* User-facing error message keys in the frontend `sdk` locale namespace
* (common-i18n `sdk.json`). A v2 error attaches one of these (plus its
* interpolation context) as `localization` at the site where the error is
* created; every layer up to HTTP passes it through untouched.
*/
const sdkErrorI18nKeys = {
	custom: {
		recordFieldValueNotNull: "httpErrors.custom.recordFieldValueNotNull",
		recordFieldValueDuplicate: "httpErrors.custom.recordFieldValueDuplicate",
		recordDeleteBlockedByRequiredLink: "httpErrors.custom.recordDeleteBlockedByRequiredLink",
		recordDeleteBlockedByRequiredLinkGeneric: "httpErrors.custom.recordDeleteBlockedByRequiredLinkGeneric",
		recordDeleteBlockedByLink: "httpErrors.custom.recordDeleteBlockedByLink",
		linkBatchDuplicate: "httpErrors.custom.linkBatchDuplicate",
		linkOneManyDuplicate: "httpErrors.custom.linkOneManyDuplicate",
		linkOneOneDuplicate: "httpErrors.custom.linkOneOneDuplicate",
		fieldMaxColumnLimit: "httpErrors.custom.fieldMaxColumnLimit",
		fieldRequiredExistingValues: "httpErrors.custom.fieldRequiredExistingValues",
		fieldUniqueExistingValues: "httpErrors.custom.fieldUniqueExistingValues"
	},
	field: {
		cycleDetectedCreateFieldGeneric: "httpErrors.field.cycleDetectedCreateFieldGeneric",
		lookupFieldNotBelongToTable: "httpErrors.field.lookupFieldNotBelongToTable",
		choiceNameAlreadyExists: "httpErrors.field.choiceNameAlreadyExists"
	},
	user: { notFound: "httpErrors.user.notFound" },
	limit: {
		fieldOptionsMaxBytes: "httpErrors.limit.fieldOptionsMaxBytes",
		selectChoicesMax: "httpErrors.limit.selectChoicesMax",
		selectChoiceNameMaxLength: "httpErrors.limit.selectChoiceNameMaxLength",
		selectDefaultValuesMax: "httpErrors.limit.selectDefaultValuesMax",
		cellValueMaxBytes: "httpErrors.limit.cellValueMaxBytes",
		recordFieldsMaxBytes: "httpErrors.limit.recordFieldsMaxBytes",
		recordsPerMutationMax: "httpErrors.limit.recordsPerMutationMax",
		computedCellValueMaxBytes: "httpErrors.limit.computedCellValueMaxBytes",
		formulaMaxLength: "httpErrors.limit.formulaMaxLength",
		formulaCompileNodesMax: "httpErrors.limit.formulaCompileNodesMax",
		formulaCompileDepthMax: "httpErrors.limit.formulaCompileDepthMax",
		formulaReferenceDepthMax: "httpErrors.limit.formulaReferenceDepthMax",
		formulaBindingsMax: "httpErrors.limit.formulaBindingsMax",
		formulaCompileBytesMax: "httpErrors.limit.formulaCompileBytesMax",
		formulaSqlBytesMax: "httpErrors.limit.formulaSqlBytesMax",
		tablesPerBaseMax: "httpErrors.limit.tablesPerBaseMax",
		fieldsPerTableMax: "httpErrors.limit.fieldsPerTableMax",
		rowsPerTableMax: "httpErrors.limit.rowsPerTableMax",
		viewsPerTableMax: "httpErrors.limit.viewsPerTableMax",
		createTableFieldsMax: "httpErrors.limit.createTableFieldsMax",
		createTableViewsMax: "httpErrors.limit.createTableViewsMax",
		createTableRecordsMax: "httpErrors.limit.createTableRecordsMax",
		viewFilterItemsMax: "httpErrors.limit.viewFilterItemsMax",
		viewFilterDepthMax: "httpErrors.limit.viewFilterDepthMax",
		viewSortItemsMax: "httpErrors.limit.viewSortItemsMax",
		viewGroupItemsMax: "httpErrors.limit.viewGroupItemsMax",
		viewOptionsMaxBytes: "httpErrors.limit.viewOptionsMaxBytes",
		nameMaxLength: "httpErrors.limit.nameMaxLength",
		descriptionMaxLength: "httpErrors.limit.descriptionMaxLength"
	}
};
const tableI18nKeys = { field: { default: {
	singleLineText: { title: "field.default.singleLineText.title" },
	longText: { title: "field.default.longText.title" },
	number: { title: "field.default.number.title" },
	rating: { title: "field.default.rating.title" },
	singleSelect: { title: "field.default.singleSelect.title" },
	multipleSelect: { title: "field.default.multipleSelect.title" },
	checkbox: { title: "field.default.checkbox.title" },
	attachment: { title: "field.default.attachment.title" },
	user: { title: "field.default.user.title" },
	date: { title: "field.default.date.title" },
	createdTime: { title: "field.default.createdTime.title" },
	lastModifiedTime: { title: "field.default.lastModifiedTime.title" },
	createdBy: { title: "field.default.createdBy.title" },
	lastModifiedBy: { title: "field.default.lastModifiedBy.title" },
	autoNumber: { title: "field.default.autoNumber.title" },
	button: { title: "field.default.button.title" },
	formula: { title: "field.default.formula.title" },
	lookup: { title: "field.default.lookup.title" },
	conditionalLookup: { title: "field.default.conditionalLookup.title" },
	rollup: {
		title: "field.default.rollup.title",
		rollup: "field.default.rollup.rollup"
	},
	conditionalRollup: { title: "field.default.conditionalRollup.title" }
} } };

//#endregion
exports.sdkErrorI18nKeys = sdkErrorI18nKeys;
exports.tableI18nKeys = tableI18nKeys;