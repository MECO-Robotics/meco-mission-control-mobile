import type { ManufacturingDetails, ManufacturingProcess, Material } from "../../types/domain";
import { ModalField } from "../../ui/editorFieldWidgets";
import { DropdownField } from "../../ui/selectionFieldWidgets";

type Props = {
  details: ManufacturingDetails | null;
  processes: ManufacturingProcess[];
  materials: Material[];
  onChange: (details: ManufacturingDetails | null) => void;
};

export function TaskManufacturingFields({ details, processes, materials, onChange }: Props) {
  const selectProcess = (processId: string) => {
    if (!processId) return onChange(null);
    if (details) return onChange({ ...details, processId });
    onChange({
      processId, quantity: 1, fulfillmentSource: "in-house",
      part: { kind: "provisional", partNumber: "", revision: "" },
      material: { kind: "specified-material", name: "" },
      fileArtifactIds: [], tolerances: [], qaRequirements: [],
    });
  };
  const processField = <DropdownField label="Process" clearLabel="No manufacturing details"
    onChange={selectProcess} value={details?.processId ?? ""}
    options={processes.filter(item => item.isActive || item.id === details?.processId)} />;
  if (!details) return processField;

  const { part, material } = details;
  const update = (patch: Partial<ManufacturingDetails>) => onChange({ ...details, ...patch });
  return <>
    {processField}
    {part.kind === "provisional" ? <>
      <ModalField label="Provisional part number" placeholder="Part number" value={part.partNumber}
        onChangeText={partNumber => update({ part: { ...part, partNumber } })} />
      <ModalField label="Revision" placeholder="Revision" value={part.revision}
        onChangeText={revision => update({ part: { ...part, revision } })} />
    </> : null}
    <DropdownField label="Fulfillment source" value={details.fulfillmentSource}
      options={[{ id: "in-house", name: "In-house" }, { id: "outsourced", name: "Outsourced" }]}
      onChange={value => update({ fulfillmentSource: value as ManufacturingDetails["fulfillmentSource"] })} />
    <DropdownField label="Material" options={materials} clearLabel="Specify material"
      value={material.kind === "inventory-material" ? material.materialId : ""}
      onChange={materialId => update({ material: materialId
        ? { kind: "inventory-material", materialId }
        : material.kind === "specified-material" ? material : { kind: "specified-material", name: "" },
      })} />
    {material.kind === "specified-material" ? (
      <ModalField label="Material specification" placeholder="Material name" value={material.name}
        onChangeText={name => update({ material: { ...material, name } })} />
    ) : null}
    <ModalField label="Manufacturing quantity" keyboardType="number-pad" placeholder="1" value={String(details.quantity)}
      onChangeText={value => update({ quantity: Math.max(1, Number(value) || 1) })} />
    <ModalField label="Tolerances (comma separated)" placeholder="±0.2 mm" value={details.tolerances.join(",")}
      onChangeText={value => update({ tolerances: value.split(",") })} />
    <ModalField label="QA requirements (comma separated)" placeholder="Deburr, dimension check" value={details.qaRequirements.join(",")}
      onChangeText={value => update({ qaRequirements: value.split(",") })} />
  </>;
}
