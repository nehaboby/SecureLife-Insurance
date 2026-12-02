// Claim types per insurance category and the documents each one needs.

export const CLAIM_TYPES = [
  // LIFE
  { code: 'DEATH', category: 'LIFE', label: 'Death Claim', docs: ['DEATH_CERTIFICATE', 'POLICY_DOCUMENT', 'NOMINEE_ID_PROOF', 'CANCELLED_CHEQUE'] },
  { code: 'MATURITY', category: 'LIFE', label: 'Maturity Claim', docs: ['POLICY_DOCUMENT', 'ID_PROOF', 'CANCELLED_CHEQUE'] },
  { code: 'SURVIVAL_BENEFIT', category: 'LIFE', label: 'Survival Benefit Claim', docs: ['ID_PROOF', 'CANCELLED_CHEQUE'] },
  { code: 'SURRENDER', category: 'LIFE', label: 'Surrender Claim', docs: ['POLICY_DOCUMENT', 'SURRENDER_FORM', 'CANCELLED_CHEQUE'] },
  { code: 'ACCIDENTAL_DEATH_BENEFIT', category: 'LIFE', label: 'Accidental Death Benefit Claim', docs: ['DEATH_CERTIFICATE', 'FIR_COPY', 'POST_MORTEM_REPORT', 'NOMINEE_ID_PROOF'] },
  { code: 'CRITICAL_ILLNESS_RIDER', category: 'LIFE', label: 'Critical Illness Rider Claim', docs: ['DIAGNOSIS_REPORT', 'MEDICAL_RECORDS', 'ID_PROOF'] },
  // HEALTH
  { code: 'CASHLESS_HOSPITALIZATION', category: 'HEALTH', label: 'Cashless Hospitalization Claim', docs: ['PRE_AUTH_FORM', 'HOSPITAL_ESTIMATE', 'ID_PROOF'] },
  { code: 'REIMBURSEMENT', category: 'HEALTH', label: 'Reimbursement Claim', docs: ['CLAIM_FORM', 'HOSPITAL_BILLS', 'DISCHARGE_SUMMARY', 'PRESCRIPTIONS'] },
  { code: 'PRE_POST_HOSPITALIZATION', category: 'HEALTH', label: 'Pre and Post Hospitalization Claim', docs: ['MEDICAL_BILLS', 'PRESCRIPTIONS', 'DISCHARGE_SUMMARY'] },
  { code: 'DAYCARE_TREATMENT', category: 'HEALTH', label: 'Daycare Treatment Claim', docs: ['HOSPITAL_BILLS', 'DISCHARGE_SUMMARY'] },
  { code: 'MATERNITY', category: 'HEALTH', label: 'Maternity Claim', docs: ['HOSPITAL_BILLS', 'DISCHARGE_SUMMARY', 'BIRTH_CERTIFICATE'] },
  { code: 'HEALTH_CRITICAL_ILLNESS', category: 'HEALTH', label: 'Critical Illness Claim', docs: ['DIAGNOSIS_REPORT', 'MEDICAL_RECORDS'] },
  { code: 'ACCIDENTAL_INJURY', category: 'HEALTH', label: 'Accidental Injury Claim', docs: ['FIR_COPY', 'HOSPITAL_BILLS', 'MEDICAL_RECORDS'] },
  { code: 'EMERGENCY_MEDICAL', category: 'HEALTH', label: 'Emergency Medical Claim', docs: ['HOSPITAL_BILLS', 'EMERGENCY_REPORT'] },
  // VEHICLE
  { code: 'ACCIDENT_DAMAGE', category: 'VEHICLE', label: 'Accident Damage Claim', docs: ['DRIVING_LICENCE', 'RC_COPY', 'REPAIR_ESTIMATE', 'VEHICLE_PHOTOS'] },
  { code: 'THEFT', category: 'VEHICLE', label: 'Theft Claim', docs: ['FIR_COPY', 'RC_COPY', 'NON_TRACEABLE_CERTIFICATE'] },
  { code: 'THIRD_PARTY_LIABILITY', category: 'VEHICLE', label: 'Third-Party Liability Claim', docs: ['FIR_COPY', 'DRIVING_LICENCE', 'RC_COPY'] },
  { code: 'VEHICLE_FIRE_DAMAGE', category: 'VEHICLE', label: 'Fire Damage Claim', docs: ['FIRE_BRIGADE_REPORT', 'RC_COPY', 'VEHICLE_PHOTOS'] },
  { code: 'NATURAL_DISASTER', category: 'VEHICLE', label: 'Natural Disaster Claim', docs: ['VEHICLE_PHOTOS', 'REPAIR_ESTIMATE', 'RC_COPY'] },
  { code: 'TOTAL_LOSS', category: 'VEHICLE', label: 'Vehicle Total Loss Claim', docs: ['RC_COPY', 'SURVEYOR_REPORT', 'VEHICLE_PHOTOS'] },
  { code: 'WINDSHIELD_DAMAGE', category: 'VEHICLE', label: 'Windshield Damage Claim', docs: ['VEHICLE_PHOTOS', 'REPAIR_ESTIMATE'] },
  // HOME
  { code: 'HOME_FIRE_DAMAGE', category: 'HOME', label: 'Fire Damage Claim', docs: ['FIRE_BRIGADE_REPORT', 'PROPERTY_PHOTOS', 'REPAIR_ESTIMATE'] },
  { code: 'THEFT_BURGLARY', category: 'HOME', label: 'Theft and Burglary Claim', docs: ['FIR_COPY', 'LIST_OF_STOLEN_ITEMS', 'PURCHASE_INVOICES'] },
  { code: 'FLOOD_DAMAGE', category: 'HOME', label: 'Flood Damage Claim', docs: ['PROPERTY_PHOTOS', 'REPAIR_ESTIMATE'] },
  { code: 'EARTHQUAKE_DAMAGE', category: 'HOME', label: 'Earthquake Damage Claim', docs: ['PROPERTY_PHOTOS', 'STRUCTURAL_ENGINEER_REPORT'] },
  { code: 'STRUCTURAL_DAMAGE', category: 'HOME', label: 'Structural Damage Claim', docs: ['STRUCTURAL_ENGINEER_REPORT', 'PROPERTY_PHOTOS', 'REPAIR_ESTIMATE'] },
  { code: 'ELECTRICAL_DAMAGE', category: 'HOME', label: 'Electrical Damage Claim', docs: ['ELECTRICIAN_REPORT', 'PURCHASE_INVOICES', 'REPAIR_ESTIMATE'] },
  { code: 'WATER_LEAKAGE', category: 'HOME', label: 'Water Leakage Claim', docs: ['PROPERTY_PHOTOS', 'PLUMBER_REPORT', 'REPAIR_ESTIMATE'] },
  // TRAVEL
  { code: 'TRAVEL_MEDICAL_EMERGENCY', category: 'TRAVEL', label: 'Medical Emergency Claim', docs: ['HOSPITAL_BILLS', 'MEDICAL_RECORDS', 'PASSPORT_COPY'] },
  { code: 'TRIP_CANCELLATION', category: 'TRAVEL', label: 'Trip Cancellation Claim', docs: ['BOOKING_INVOICES', 'CANCELLATION_PROOF'] },
  { code: 'FLIGHT_DELAY', category: 'TRAVEL', label: 'Flight Delay Claim', docs: ['BOARDING_PASS', 'AIRLINE_DELAY_CERTIFICATE'] },
  { code: 'BAGGAGE_LOSS', category: 'TRAVEL', label: 'Baggage Loss Claim', docs: ['PROPERTY_IRREGULARITY_REPORT', 'BOARDING_PASS', 'PURCHASE_INVOICES'] },
  { code: 'PASSPORT_LOSS', category: 'TRAVEL', label: 'Passport Loss Claim', docs: ['POLICE_REPORT', 'PASSPORT_COPY'] },
  { code: 'EMERGENCY_EVACUATION', category: 'TRAVEL', label: 'Emergency Evacuation Claim', docs: ['MEDICAL_RECORDS', 'EVACUATION_INVOICE'] },
  { code: 'TRAVEL_PERSONAL_ACCIDENT', category: 'TRAVEL', label: 'Personal Accident Claim', docs: ['POLICE_REPORT', 'MEDICAL_RECORDS', 'PASSPORT_COPY'] },
];

export const claimTypesFor = (category) => CLAIM_TYPES.filter((t) => !category || t.category === category);
export const claimType = (code) => CLAIM_TYPES.find((t) => t.code === code);

/** Allowed claim status transitions. */
export const CLAIM_TRANSITIONS = {
  SUBMITTED: ['UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'REJECTED'],
  UNDER_REVIEW: ['DOCUMENTS_REQUIRED', 'APPROVED', 'REJECTED'],
  DOCUMENTS_REQUIRED: ['DOCUMENTS_SUBMITTED', 'REJECTED'],
  DOCUMENTS_SUBMITTED: ['UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'APPROVED', 'REJECTED'],
  APPROVED: ['PROCESSING'],
  PROCESSING: ['SETTLED'],
  SETTLED: ['CLOSED'],
  REJECTED: ['CLOSED'],
  CLOSED: [],
};

/** Allowed policy status transitions. */
export const POLICY_TRANSITIONS = {
  DRAFT: ['APPLICATION_SUBMITTED', 'CANCELLED'],
  APPLICATION_SUBMITTED: ['UNDER_REVIEW', 'PAYMENT_PENDING', 'CANCELLED'],
  UNDER_REVIEW: ['PAYMENT_PENDING', 'CANCELLED'],
  PAYMENT_PENDING: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['RENEWAL_PENDING', 'EXPIRED', 'CANCELLED', 'SUSPENDED'],
  RENEWAL_PENDING: ['ACTIVE', 'EXPIRED', 'CANCELLED'],
  EXPIRED: ['RENEWAL_PENDING'],
  SUSPENDED: ['ACTIVE', 'CANCELLED'],
  CANCELLED: [],
};

export const OPEN_CLAIM_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_REQUIRED', 'DOCUMENTS_SUBMITTED', 'APPROVED', 'PROCESSING'];
