export interface RISRow {
  stockNo: string;
  unit: string;
  description: string;
  quantity: string;
  stockYes: string;
  stockNo_: string;
  issueQuantity: string;
  remarks: string;
}

export interface RISFormData {
  entityName: string;
  fundCluster: string;
  division: string;
  office: string;
  rcCode: string;
  risNo: string;
  purpose: string;
  requestedBy: string;
  approvedBy: string;
  issuedBy: string;
  receivedBy: string;
  requestedByDesig: string;
  approvedByDesig: string;
  issuedByDesig: string;
  receivedByDesig: string;
  requestedByDate: string;
  approvedByDate: string;
  issuedByDate: string;
  receivedByDate: string;
}

export interface RISSignatory {
  sig: string;
  name: string;
  desig: string;
  date: string;
}
