//#region src/index.d.ts
/**
 * User-facing error message keys in the frontend `sdk` locale namespace
 * (common-i18n `sdk.json`). A v2 error attaches one of these (plus its
 * interpolation context) as `localization` at the site where the error is
 * created; every layer up to HTTP passes it through untouched.
 */
declare const sdkErrorI18nKeys: {
  readonly custom: {
    readonly recordFieldValueNotNull: "httpErrors.custom.recordFieldValueNotNull";
    readonly recordFieldValueDuplicate: "httpErrors.custom.recordFieldValueDuplicate";
    readonly recordDeleteBlockedByRequiredLink: "httpErrors.custom.recordDeleteBlockedByRequiredLink";
    readonly recordDeleteBlockedByRequiredLinkGeneric: "httpErrors.custom.recordDeleteBlockedByRequiredLinkGeneric";
    readonly recordDeleteBlockedByLink: "httpErrors.custom.recordDeleteBlockedByLink";
    readonly linkBatchDuplicate: "httpErrors.custom.linkBatchDuplicate";
    readonly linkOneManyDuplicate: "httpErrors.custom.linkOneManyDuplicate";
    readonly linkOneOneDuplicate: "httpErrors.custom.linkOneOneDuplicate";
    readonly fieldMaxColumnLimit: "httpErrors.custom.fieldMaxColumnLimit";
    readonly fieldRequiredExistingValues: "httpErrors.custom.fieldRequiredExistingValues";
    readonly fieldUniqueExistingValues: "httpErrors.custom.fieldUniqueExistingValues";
  };
  readonly field: {
    readonly cycleDetectedCreateFieldGeneric: "httpErrors.field.cycleDetectedCreateFieldGeneric";
    readonly lookupFieldNotBelongToTable: "httpErrors.field.lookupFieldNotBelongToTable";
    readonly choiceNameAlreadyExists: "httpErrors.field.choiceNameAlreadyExists";
  };
  readonly user: {
    readonly notFound: "httpErrors.user.notFound";
  };
  readonly limit: {
    readonly fieldOptionsMaxBytes: "httpErrors.limit.fieldOptionsMaxBytes";
    readonly selectChoicesMax: "httpErrors.limit.selectChoicesMax";
    readonly selectChoiceNameMaxLength: "httpErrors.limit.selectChoiceNameMaxLength";
    readonly selectDefaultValuesMax: "httpErrors.limit.selectDefaultValuesMax";
    readonly cellValueMaxBytes: "httpErrors.limit.cellValueMaxBytes";
    readonly recordFieldsMaxBytes: "httpErrors.limit.recordFieldsMaxBytes";
    readonly recordsPerMutationMax: "httpErrors.limit.recordsPerMutationMax";
    readonly computedCellValueMaxBytes: "httpErrors.limit.computedCellValueMaxBytes";
    readonly formulaMaxLength: "httpErrors.limit.formulaMaxLength";
    readonly formulaCompileNodesMax: "httpErrors.limit.formulaCompileNodesMax";
    readonly formulaCompileDepthMax: "httpErrors.limit.formulaCompileDepthMax";
    readonly formulaReferenceDepthMax: "httpErrors.limit.formulaReferenceDepthMax";
    readonly formulaBindingsMax: "httpErrors.limit.formulaBindingsMax";
    readonly formulaCompileBytesMax: "httpErrors.limit.formulaCompileBytesMax";
    readonly formulaSqlBytesMax: "httpErrors.limit.formulaSqlBytesMax";
    readonly tablesPerBaseMax: "httpErrors.limit.tablesPerBaseMax";
    readonly fieldsPerTableMax: "httpErrors.limit.fieldsPerTableMax";
    readonly rowsPerTableMax: "httpErrors.limit.rowsPerTableMax";
    readonly viewsPerTableMax: "httpErrors.limit.viewsPerTableMax";
    readonly createTableFieldsMax: "httpErrors.limit.createTableFieldsMax";
    readonly createTableViewsMax: "httpErrors.limit.createTableViewsMax";
    readonly createTableRecordsMax: "httpErrors.limit.createTableRecordsMax";
    readonly viewFilterItemsMax: "httpErrors.limit.viewFilterItemsMax";
    readonly viewFilterDepthMax: "httpErrors.limit.viewFilterDepthMax";
    readonly viewSortItemsMax: "httpErrors.limit.viewSortItemsMax";
    readonly viewGroupItemsMax: "httpErrors.limit.viewGroupItemsMax";
    readonly viewOptionsMaxBytes: "httpErrors.limit.viewOptionsMaxBytes";
    readonly nameMaxLength: "httpErrors.limit.nameMaxLength";
    readonly descriptionMaxLength: "httpErrors.limit.descriptionMaxLength";
  };
};
type SdkErrorI18nKey = 'httpErrors.custom.recordFieldValueNotNull' | 'httpErrors.user.notFound' | 'httpErrors.custom.recordFieldValueDuplicate' | 'httpErrors.custom.recordDeleteBlockedByRequiredLink' | 'httpErrors.custom.recordDeleteBlockedByRequiredLinkGeneric' | 'httpErrors.custom.recordDeleteBlockedByLink' | 'httpErrors.custom.linkBatchDuplicate' | 'httpErrors.custom.linkOneManyDuplicate' | 'httpErrors.custom.linkOneOneDuplicate' | 'httpErrors.custom.fieldMaxColumnLimit' | 'httpErrors.custom.fieldRequiredExistingValues' | 'httpErrors.custom.fieldUniqueExistingValues' | 'httpErrors.field.cycleDetectedCreateFieldGeneric' | 'httpErrors.field.lookupFieldNotBelongToTable' | 'httpErrors.field.choiceNameAlreadyExists' | 'httpErrors.limit.fieldOptionsMaxBytes' | 'httpErrors.limit.selectChoicesMax' | 'httpErrors.limit.selectChoiceNameMaxLength' | 'httpErrors.limit.selectDefaultValuesMax' | 'httpErrors.limit.cellValueMaxBytes' | 'httpErrors.limit.recordFieldsMaxBytes' | 'httpErrors.limit.recordsPerMutationMax' | 'httpErrors.limit.computedCellValueMaxBytes' | 'httpErrors.limit.formulaMaxLength' | 'httpErrors.limit.formulaCompileNodesMax' | 'httpErrors.limit.formulaCompileDepthMax' | 'httpErrors.limit.formulaReferenceDepthMax' | 'httpErrors.limit.formulaBindingsMax' | 'httpErrors.limit.formulaCompileBytesMax' | 'httpErrors.limit.formulaSqlBytesMax' | 'httpErrors.limit.tablesPerBaseMax' | 'httpErrors.limit.fieldsPerTableMax' | 'httpErrors.limit.rowsPerTableMax' | 'httpErrors.limit.viewsPerTableMax' | 'httpErrors.limit.createTableFieldsMax' | 'httpErrors.limit.createTableViewsMax' | 'httpErrors.limit.createTableRecordsMax' | 'httpErrors.limit.viewFilterItemsMax' | 'httpErrors.limit.viewFilterDepthMax' | 'httpErrors.limit.viewSortItemsMax' | 'httpErrors.limit.viewGroupItemsMax' | 'httpErrors.limit.viewOptionsMaxBytes' | 'httpErrors.limit.nameMaxLength' | 'httpErrors.limit.descriptionMaxLength';
declare const tableI18nKeys: {
  readonly field: {
    readonly default: {
      readonly singleLineText: {
        readonly title: "field.default.singleLineText.title";
      };
      readonly longText: {
        readonly title: "field.default.longText.title";
      };
      readonly number: {
        readonly title: "field.default.number.title";
      };
      readonly rating: {
        readonly title: "field.default.rating.title";
      };
      readonly singleSelect: {
        readonly title: "field.default.singleSelect.title";
      };
      readonly multipleSelect: {
        readonly title: "field.default.multipleSelect.title";
      };
      readonly checkbox: {
        readonly title: "field.default.checkbox.title";
      };
      readonly attachment: {
        readonly title: "field.default.attachment.title";
      };
      readonly user: {
        readonly title: "field.default.user.title";
      };
      readonly date: {
        readonly title: "field.default.date.title";
      };
      readonly createdTime: {
        readonly title: "field.default.createdTime.title";
      };
      readonly lastModifiedTime: {
        readonly title: "field.default.lastModifiedTime.title";
      };
      readonly createdBy: {
        readonly title: "field.default.createdBy.title";
      };
      readonly lastModifiedBy: {
        readonly title: "field.default.lastModifiedBy.title";
      };
      readonly autoNumber: {
        readonly title: "field.default.autoNumber.title";
      };
      readonly button: {
        readonly title: "field.default.button.title";
      };
      readonly formula: {
        readonly title: "field.default.formula.title";
      };
      readonly lookup: {
        readonly title: "field.default.lookup.title";
      };
      readonly conditionalLookup: {
        readonly title: "field.default.conditionalLookup.title";
      };
      readonly rollup: {
        readonly title: "field.default.rollup.title";
        readonly rollup: "field.default.rollup.rollup";
      };
      readonly conditionalRollup: {
        readonly title: "field.default.conditionalRollup.title";
      };
    };
  };
};
type TableI18nKey = 'field.default.singleLineText.title' | 'field.default.longText.title' | 'field.default.number.title' | 'field.default.rating.title' | 'field.default.singleSelect.title' | 'field.default.multipleSelect.title' | 'field.default.checkbox.title' | 'field.default.attachment.title' | 'field.default.user.title' | 'field.default.date.title' | 'field.default.createdTime.title' | 'field.default.lastModifiedTime.title' | 'field.default.createdBy.title' | 'field.default.lastModifiedBy.title' | 'field.default.autoNumber.title' | 'field.default.button.title' | 'field.default.formula.title' | 'field.default.lookup.title' | 'field.default.conditionalLookup.title' | 'field.default.rollup.title' | 'field.default.rollup.rollup' | 'field.default.conditionalRollup.title';
//#endregion
export { SdkErrorI18nKey, TableI18nKey, sdkErrorI18nKeys, tableI18nKeys };
//# sourceMappingURL=index.d.ts.map