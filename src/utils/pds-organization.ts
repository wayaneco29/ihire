/** The official PDS stores the organization and address in a single cell. */
export function formatPdsOrganization(name: string, address: string) {
  return [name.trim(), address.trim()].filter(Boolean).join("\n");
}

export function splitPdsOrganization(value: string) {
  const [name = "", ...address] = value.split(/\r?\n/);
  return { organization_name: name, organization_address: address.join("\n") };
}
