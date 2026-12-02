// Sample insurance catalog: 5 categories and 34 plans (seeded into localStorage on first run).
export const SEED_CATEGORIES = [
  {
    "code": "LIFE",
    "name": "Life Insurance",
    "description": "Protect your family's financial future with term, savings, investment and retirement plans.",
    "icon": "heart",
    "displayOrder": 1
  },
  {
    "code": "HEALTH",
    "name": "Health Insurance",
    "description": "Cashless hospitalisation and complete medical protection for you and your family.",
    "icon": "activity",
    "displayOrder": 2
  },
  {
    "code": "VEHICLE",
    "name": "Vehicle Insurance",
    "description": "Comprehensive and third-party cover for two-wheelers, cars, commercial and electric vehicles.",
    "icon": "car",
    "displayOrder": 3
  },
  {
    "code": "HOME",
    "name": "Home Insurance",
    "description": "Protect your home structure and belongings against fire, theft and natural calamities.",
    "icon": "home",
    "displayOrder": 4
  },
  {
    "code": "TRAVEL",
    "name": "Travel Insurance",
    "description": "Medical emergencies, trip cancellations and baggage loss covered wherever you travel.",
    "icon": "plane",
    "displayOrder": 5
  }
];

export const SEED_PRODUCTS = [
  {
    "id": 1,
    "code": "LIFE_TERM",
    "categoryCode": "LIFE",
    "name": "SecureLife Term Plan",
    "tagline": "Pure protection at the lowest premium",
    "description": "High life cover at an affordable premium. The full sum assured is paid to nominees on the death of the life assured during the policy term.",
    "baseRate": 1.0,
    "minSumInsured": 2500000,
    "maxSumInsured": 100000000,
    "minTermYears": 10,
    "maxTermYears": 40,
    "minEntryAge": 18,
    "maxEntryAge": 65,
    "waitingPeriodDays": 0,
    "features": [
      "Cover up to Rs 10 crore",
      "Tax benefits u/s 80C and 10(10D)",
      "Optional accidental death and critical illness riders"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Death benefit",
        "description": "100% of sum assured paid to nominee"
      },
      {
        "title": "Terminal illness",
        "description": "Accelerated payout on diagnosis of terminal illness"
      },
      {
        "title": "Accidental death rider",
        "description": "Additional sum assured on accidental death (optional rider)"
      },
      {
        "title": "Critical illness rider",
        "description": "Lump sum on diagnosis of listed critical illnesses (optional rider)"
      }
    ],
    "exclusions": [
      {
        "title": "Suicide in first year",
        "description": "80% of premiums refunded only"
      },
      {
        "title": "Non-disclosure",
        "description": "Claims arising from undisclosed pre-existing conditions"
      },
      {
        "title": "Hazardous activities",
        "description": "Death while participating in undisclosed hazardous sports"
      }
    ]
  },
  {
    "id": 2,
    "code": "LIFE_WHOLE",
    "categoryCode": "LIFE",
    "name": "SecureLife Whole Life Plan",
    "tagline": "Lifelong cover up to age 99",
    "description": "Life cover for the whole of life up to age 99 with guaranteed death benefit and bonus additions.",
    "baseRate": 18.0,
    "minSumInsured": 500000,
    "maxSumInsured": 50000000,
    "minTermYears": 15,
    "maxTermYears": 40,
    "minEntryAge": 18,
    "maxEntryAge": 60,
    "waitingPeriodDays": 0,
    "features": [
      "Cover till age 99",
      "Guaranteed additions",
      "Loan facility after 3 years"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Death benefit",
        "description": "Sum assured plus accrued bonuses"
      },
      {
        "title": "Policy loan",
        "description": "Up to 80% of surrender value"
      },
      {
        "title": "Paid-up value",
        "description": "Continued cover after 3 years of premiums"
      }
    ],
    "exclusions": [
      {
        "title": "Suicide in first year",
        "description": "Only premiums paid are refunded"
      },
      {
        "title": "Fraud or misrepresentation",
        "description": "Policy void on proven fraud"
      }
    ]
  },
  {
    "id": 3,
    "code": "LIFE_ENDOWMENT",
    "categoryCode": "LIFE",
    "name": "SecureLife Endowment Plan",
    "tagline": "Savings with life cover",
    "description": "Combines life protection with disciplined savings. Maturity benefit paid if the life assured survives the term.",
    "baseRate": 45.0,
    "minSumInsured": 200000,
    "maxSumInsured": 20000000,
    "minTermYears": 10,
    "maxTermYears": 30,
    "minEntryAge": 18,
    "maxEntryAge": 60,
    "waitingPeriodDays": 0,
    "features": [
      "Guaranteed maturity benefit",
      "Reversionary bonus",
      "Death and maturity cover"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Maturity benefit",
        "description": "Sum assured plus bonuses on survival"
      },
      {
        "title": "Death benefit",
        "description": "Higher of sum assured or 10x annual premium plus bonus"
      },
      {
        "title": "Surrender value",
        "description": "Available after 2 full years of premium"
      }
    ],
    "exclusions": [
      {
        "title": "Suicide in first year",
        "description": "Only premiums paid are refunded"
      },
      {
        "title": "Lapsed policy",
        "description": "No benefit if premiums are not paid within grace period"
      }
    ]
  },
  {
    "id": 4,
    "code": "LIFE_MONEY_BACK",
    "categoryCode": "LIFE",
    "name": "SecureLife Money Back Plan",
    "tagline": "Regular survival payouts",
    "description": "Periodic survival benefits paid at fixed intervals during the term, with the balance at maturity and full life cover throughout.",
    "baseRate": 50.0,
    "minSumInsured": 200000,
    "maxSumInsured": 10000000,
    "minTermYears": 15,
    "maxTermYears": 25,
    "minEntryAge": 18,
    "maxEntryAge": 55,
    "waitingPeriodDays": 0,
    "features": [
      "20% payout every 5 years",
      "Full death benefit despite payouts",
      "Bonus on maturity"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Survival benefit",
        "description": "Percentage of sum assured paid every 5 years"
      },
      {
        "title": "Maturity benefit",
        "description": "Balance sum assured plus bonus"
      },
      {
        "title": "Death benefit",
        "description": "Full sum assured irrespective of survival payouts"
      }
    ],
    "exclusions": [
      {
        "title": "Suicide in first year",
        "description": "Only premiums paid are refunded"
      },
      {
        "title": "Lapsed policy",
        "description": "Survival benefits stop if the policy lapses"
      }
    ]
  },
  {
    "id": 5,
    "code": "LIFE_ULIP",
    "categoryCode": "LIFE",
    "name": "SecureLife Wealth ULIP",
    "tagline": "Market-linked growth with cover",
    "description": "Unit Linked Insurance Plan investing premiums in equity, debt or balanced funds with life cover. Five-year lock-in.",
    "baseRate": 80.0,
    "minSumInsured": 500000,
    "maxSumInsured": 50000000,
    "minTermYears": 10,
    "maxTermYears": 30,
    "minEntryAge": 18,
    "maxEntryAge": 60,
    "waitingPeriodDays": 0,
    "features": [
      "Choice of 4 funds",
      "Free fund switches",
      "Partial withdrawal after 5 years"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Fund value",
        "description": "Market value of units on maturity"
      },
      {
        "title": "Death benefit",
        "description": "Higher of sum assured or fund value"
      },
      {
        "title": "Partial withdrawal",
        "description": "Allowed after 5-year lock-in"
      }
    ],
    "exclusions": [
      {
        "title": "Market risk",
        "description": "Investment risk is borne by the policyholder"
      },
      {
        "title": "Surrender in lock-in",
        "description": "Fund value paid only after 5 years"
      }
    ]
  },
  {
    "id": 6,
    "code": "LIFE_CHILD",
    "categoryCode": "LIFE",
    "name": "SecureLife Child Future Plan",
    "tagline": "Secure your child's education",
    "description": "Builds a corpus for your child's education and milestones. Future premiums are waived if the parent dies during the term.",
    "baseRate": 45.0,
    "minSumInsured": 500000,
    "maxSumInsured": 20000000,
    "minTermYears": 10,
    "maxTermYears": 25,
    "minEntryAge": 21,
    "maxEntryAge": 55,
    "waitingPeriodDays": 0,
    "features": [
      "Premium waiver on parent's death",
      "Milestone payouts at ages 18 and 21",
      "Maturity bonus"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Waiver of premium",
        "description": "Future premiums paid by insurer on parent's death"
      },
      {
        "title": "Milestone benefit",
        "description": "Payouts for higher education"
      },
      {
        "title": "Maturity benefit",
        "description": "Sum assured plus bonuses"
      }
    ],
    "exclusions": [
      {
        "title": "Suicide in first year",
        "description": "Only premiums paid are refunded"
      },
      {
        "title": "Non-disclosure",
        "description": "Undisclosed medical history of the parent"
      }
    ]
  },
  {
    "id": 7,
    "code": "LIFE_PENSION",
    "categoryCode": "LIFE",
    "name": "SecureLife Pension Plan",
    "tagline": "Guaranteed income for retirement",
    "description": "Accumulate a retirement corpus and convert it into a lifelong annuity. Vesting age between 45 and 75.",
    "baseRate": 60.0,
    "minSumInsured": 500000,
    "maxSumInsured": 50000000,
    "minTermYears": 10,
    "maxTermYears": 35,
    "minEntryAge": 25,
    "maxEntryAge": 65,
    "waitingPeriodDays": 0,
    "features": [
      "Lifelong annuity",
      "Commutation up to 60%",
      "Tax benefit u/s 80CCC"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Vesting benefit",
        "description": "Corpus converted to annuity at vesting"
      },
      {
        "title": "Death before vesting",
        "description": "Higher of fund value or 105% of premiums"
      },
      {
        "title": "Commutation",
        "description": "Up to 60% lump sum at vesting"
      }
    ],
    "exclusions": [
      {
        "title": "Early withdrawal",
        "description": "Not allowed before vesting except surrender"
      },
      {
        "title": "Lapsed policy",
        "description": "Reduced benefits on premium default"
      }
    ]
  },
  {
    "id": 8,
    "code": "LIFE_GROUP",
    "categoryCode": "LIFE",
    "name": "SecureLife Group Term",
    "tagline": "Employee life cover for organisations",
    "description": "One-year renewable group term life cover for employees of an organisation.",
    "baseRate": 0.8,
    "minSumInsured": 100000,
    "maxSumInsured": 10000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 18,
    "maxEntryAge": 65,
    "waitingPeriodDays": 0,
    "features": [
      "No medical up to free cover limit",
      "Employer paid",
      "Annual renewal"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Death benefit",
        "description": "Sum assured per member to nominee"
      },
      {
        "title": "Accidental death",
        "description": "Optional double benefit"
      }
    ],
    "exclusions": [
      {
        "title": "Suicide",
        "description": "Excluded in first year of membership"
      },
      {
        "title": "Ex-employees",
        "description": "Cover ends on leaving the organisation"
      }
    ]
  },
  {
    "id": 9,
    "code": "HEALTH_INDIVIDUAL",
    "categoryCode": "HEALTH",
    "name": "CareShield Individual",
    "tagline": "Complete cover for one adult",
    "description": "Individual health plan with cashless treatment at 7,500+ network hospitals, pre and post hospitalisation and daycare procedures.",
    "baseRate": 16.0,
    "minSumInsured": 300000,
    "maxSumInsured": 10000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 65,
    "waitingPeriodDays": 30,
    "features": [
      "Cashless at 7,500+ hospitals",
      "No room rent capping",
      "Free annual health check-up"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "In-patient hospitalisation",
        "description": "Room, ICU, doctor fees, medicines"
      },
      {
        "title": "Pre and post hospitalisation",
        "description": "30 days before and 60 days after"
      },
      {
        "title": "Daycare procedures",
        "description": "580+ daycare treatments"
      },
      {
        "title": "Ambulance",
        "description": "Up to Rs 3,000 per hospitalisation"
      }
    ],
    "exclusions": [
      {
        "title": "Pre-existing diseases",
        "description": "Covered after 36 months"
      },
      {
        "title": "Cosmetic treatment",
        "description": "Unless required due to accident"
      },
      {
        "title": "Initial waiting period",
        "description": "30 days except accidents"
      }
    ]
  },
  {
    "id": 10,
    "code": "HEALTH_FAMILY_FLOATER",
    "categoryCode": "HEALTH",
    "name": "CareShield Family Floater",
    "tagline": "One sum insured for the whole family",
    "description": "Shared sum insured for self, spouse, children and dependent parents with automatic restoration of the cover.",
    "baseRate": 14.0,
    "minSumInsured": 500000,
    "maxSumInsured": 10000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 65,
    "waitingPeriodDays": 30,
    "features": [
      "Covers up to 6 members",
      "100% restoration benefit",
      "No-claim bonus up to 100%"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "In-patient hospitalisation",
        "description": "For any insured family member"
      },
      {
        "title": "Restoration",
        "description": "Sum insured restored once per year"
      },
      {
        "title": "Pre and post hospitalisation",
        "description": "30 and 60 days"
      },
      {
        "title": "Newborn cover",
        "description": "From day 91"
      }
    ],
    "exclusions": [
      {
        "title": "Pre-existing diseases",
        "description": "Covered after 36 months"
      },
      {
        "title": "Infertility treatment",
        "description": "Not covered"
      },
      {
        "title": "Self-inflicted injuries",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 11,
    "code": "HEALTH_SENIOR",
    "categoryCode": "HEALTH",
    "name": "CareShield Senior Citizen",
    "tagline": "Health cover for 60+",
    "description": "Specially designed for senior citizens with cover for age-related illnesses and domiciliary treatment.",
    "baseRate": 22.0,
    "minSumInsured": 200000,
    "maxSumInsured": 2500000,
    "minTermYears": 1,
    "maxTermYears": 2,
    "minEntryAge": 60,
    "maxEntryAge": 80,
    "waitingPeriodDays": 30,
    "features": [
      "Entry up to age 80",
      "Pre-existing covered after 12 months",
      "Domiciliary treatment"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Hospitalisation",
        "description": "Including age-related ailments"
      },
      {
        "title": "Domiciliary care",
        "description": "Treatment at home when advised"
      },
      {
        "title": "AYUSH treatment",
        "description": "Ayurveda, Unani, Siddha, Homeopathy"
      }
    ],
    "exclusions": [
      {
        "title": "Co-payment",
        "description": "20% co-payment on every claim"
      },
      {
        "title": "Pre-existing diseases",
        "description": "Covered after 12 months"
      }
    ]
  },
  {
    "id": 12,
    "code": "HEALTH_CRITICAL_ILLNESS",
    "categoryCode": "HEALTH",
    "name": "CareShield Critical Illness",
    "tagline": "Lump sum on diagnosis",
    "description": "Pays the full sum insured on first diagnosis of any of 32 listed critical illnesses including cancer, heart attack and stroke.",
    "baseRate": 6.0,
    "minSumInsured": 500000,
    "maxSumInsured": 10000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 65,
    "waitingPeriodDays": 90,
    "features": [
      "32 critical illnesses",
      "Lump sum payout",
      "Use money freely"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Cancer of specified severity",
        "description": "100% sum insured"
      },
      {
        "title": "First heart attack",
        "description": "100% sum insured"
      },
      {
        "title": "Kidney failure",
        "description": "100% sum insured"
      },
      {
        "title": "Stroke with permanent symptoms",
        "description": "100% sum insured"
      }
    ],
    "exclusions": [
      {
        "title": "Survival period",
        "description": "Insured must survive 30 days after diagnosis"
      },
      {
        "title": "Waiting period",
        "description": "90 days from inception"
      },
      {
        "title": "Pre-existing illness",
        "description": "Listed illnesses existing before cover"
      }
    ]
  },
  {
    "id": 13,
    "code": "HEALTH_PERSONAL_ACCIDENT",
    "categoryCode": "HEALTH",
    "name": "CareShield Personal Accident",
    "tagline": "Accidental death and disability",
    "description": "Covers accidental death, permanent total and partial disability, and temporary total disability.",
    "baseRate": 1.2,
    "minSumInsured": 500000,
    "maxSumInsured": 20000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 70,
    "waitingPeriodDays": 0,
    "features": [
      "Worldwide 24x7 cover",
      "Weekly income benefit",
      "Child education benefit"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Accidental death",
        "description": "100% sum insured"
      },
      {
        "title": "Permanent total disability",
        "description": "100% sum insured"
      },
      {
        "title": "Temporary total disability",
        "description": "1% of SI per week up to 100 weeks"
      }
    ],
    "exclusions": [
      {
        "title": "Intoxication",
        "description": "Injury under influence of alcohol or drugs"
      },
      {
        "title": "War and terrorism",
        "description": "Not covered"
      },
      {
        "title": "Self-inflicted injury",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 14,
    "code": "HEALTH_GROUP",
    "categoryCode": "HEALTH",
    "name": "CareShield Group Health",
    "tagline": "Employee health benefits",
    "description": "Group mediclaim for employees and their families with day-one cover for pre-existing diseases and maternity.",
    "baseRate": 10.0,
    "minSumInsured": 100000,
    "maxSumInsured": 1000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 18,
    "maxEntryAge": 65,
    "waitingPeriodDays": 0,
    "features": [
      "Pre-existing covered from day 1",
      "Maternity cover",
      "Cashless network"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Hospitalisation",
        "description": "For employee and dependants"
      },
      {
        "title": "Maternity",
        "description": "Up to Rs 50,000"
      },
      {
        "title": "Pre-existing diseases",
        "description": "Covered from day one"
      }
    ],
    "exclusions": [
      {
        "title": "Cosmetic surgery",
        "description": "Not covered"
      },
      {
        "title": "Ex-employees",
        "description": "Cover ends on exit"
      }
    ]
  },
  {
    "id": 15,
    "code": "HEALTH_MATERNITY",
    "categoryCode": "HEALTH",
    "name": "CareShield Maternity Plus",
    "tagline": "Maternity and newborn care",
    "description": "Covers normal and caesarean delivery, pre and post natal expenses and newborn baby care.",
    "baseRate": 30.0,
    "minSumInsured": 100000,
    "maxSumInsured": 1000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 45,
    "waitingPeriodDays": 270,
    "features": [
      "Normal and C-section delivery",
      "Newborn cover for 90 days",
      "Vaccination cover"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Delivery expenses",
        "description": "Normal and caesarean"
      },
      {
        "title": "Pre and post natal",
        "description": "Up to 30 and 60 days"
      },
      {
        "title": "Newborn care",
        "description": "Hospitalisation of newborn"
      }
    ],
    "exclusions": [
      {
        "title": "Waiting period",
        "description": "9 months from policy start"
      },
      {
        "title": "More than two deliveries",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 16,
    "code": "HEALTH_SUPER_TOPUP",
    "categoryCode": "HEALTH",
    "name": "CareShield Super Top-up",
    "tagline": "Boost cover after deductible",
    "description": "Extends your health cover beyond a chosen deductible at a very low premium; aggregate deductible across the year.",
    "baseRate": 3.0,
    "minSumInsured": 500000,
    "maxSumInsured": 10000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 65,
    "waitingPeriodDays": 30,
    "features": [
      "Aggregate deductible",
      "Very low premium",
      "Cover up to Rs 1 crore"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Hospitalisation above deductible",
        "description": "Pays once the yearly deductible is crossed"
      },
      {
        "title": "Pre and post hospitalisation",
        "description": "30 and 60 days"
      }
    ],
    "exclusions": [
      {
        "title": "Claims within deductible",
        "description": "Payable by base policy or insured"
      },
      {
        "title": "Pre-existing diseases",
        "description": "Covered after 36 months"
      }
    ]
  },
  {
    "id": 17,
    "code": "VEHICLE_TWO_WHEELER",
    "categoryCode": "VEHICLE",
    "name": "DriveSafe Two-Wheeler",
    "tagline": "Complete bike protection",
    "description": "Comprehensive cover for motorcycles and scooters including own damage, theft and third-party liability.",
    "baseRate": 25.0,
    "minSumInsured": 20000,
    "maxSumInsured": 500000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Instant policy",
      "Zero depreciation add-on",
      "Cashless at 3,000+ garages"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Own damage",
        "description": "Accident, fire, theft, natural calamities"
      },
      {
        "title": "Third-party liability",
        "description": "Unlimited for death, Rs 1 lakh property"
      },
      {
        "title": "Personal accident owner-driver",
        "description": "Rs 15 lakh"
      }
    ],
    "exclusions": [
      {
        "title": "Drunk driving",
        "description": "Not covered"
      },
      {
        "title": "Invalid licence",
        "description": "Not covered"
      },
      {
        "title": "Wear and tear",
        "description": "Mechanical breakdown not covered"
      }
    ]
  },
  {
    "id": 18,
    "code": "VEHICLE_FOUR_WHEELER",
    "categoryCode": "VEHICLE",
    "name": "DriveSafe Private Car",
    "tagline": "Private car protection",
    "description": "Package policy for private cars with own damage, third-party liability and 20+ optional add-ons.",
    "baseRate": 25.0,
    "minSumInsured": 200000,
    "maxSumInsured": 5000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Cashless at 5,000+ garages",
      "24x7 roadside assistance",
      "No-claim bonus up to 50%"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Own damage",
        "description": "Accident, fire, theft, flood, earthquake"
      },
      {
        "title": "Third-party liability",
        "description": "As per Motor Vehicles Act"
      },
      {
        "title": "Roadside assistance",
        "description": "Towing, flat tyre, battery jump-start"
      }
    ],
    "exclusions": [
      {
        "title": "Drunk driving",
        "description": "Not covered"
      },
      {
        "title": "Consequential loss",
        "description": "Not covered"
      },
      {
        "title": "Driving without valid licence",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 19,
    "code": "VEHICLE_COMPREHENSIVE",
    "categoryCode": "VEHICLE",
    "name": "DriveSafe Comprehensive Plus",
    "tagline": "Bumper-to-bumper cover",
    "description": "Comprehensive cover with zero depreciation, engine protect and return-to-invoice built in.",
    "baseRate": 32.0,
    "minSumInsured": 200000,
    "maxSumInsured": 10000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Zero depreciation",
      "Engine protection",
      "Return to invoice"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Zero depreciation",
        "description": "Full claim on parts without depreciation"
      },
      {
        "title": "Engine protection",
        "description": "Water ingress and hydrostatic lock"
      },
      {
        "title": "Return to invoice",
        "description": "Invoice value on total loss or theft"
      }
    ],
    "exclusions": [
      {
        "title": "Vehicle older than 5 years",
        "description": "Zero-dep not available"
      },
      {
        "title": "Drunk driving",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 20,
    "code": "VEHICLE_THIRD_PARTY",
    "categoryCode": "VEHICLE",
    "name": "DriveSafe Third-Party",
    "tagline": "Mandatory legal cover",
    "description": "Mandatory third-party liability cover as required under the Motor Vehicles Act, 1988.",
    "baseRate": 8.0,
    "minSumInsured": 20000,
    "maxSumInsured": 5000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Legally mandatory",
      "Lowest premium",
      "Instant issuance"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Third-party death or injury",
        "description": "Unlimited liability"
      },
      {
        "title": "Third-party property damage",
        "description": "Up to Rs 7.5 lakh"
      }
    ],
    "exclusions": [
      {
        "title": "Own damage",
        "description": "Damage to your own vehicle is not covered"
      },
      {
        "title": "Theft of own vehicle",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 21,
    "code": "VEHICLE_OWN_DAMAGE",
    "categoryCode": "VEHICLE",
    "name": "DriveSafe Standalone Own Damage",
    "tagline": "Own damage for vehicles with TP cover",
    "description": "Standalone own damage cover for vehicles that already have an active third-party policy.",
    "baseRate": 18.0,
    "minSumInsured": 50000,
    "maxSumInsured": 5000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Buy separately from TP",
      "Add-ons available",
      "NCB transfer"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Own damage",
        "description": "Accident, fire, theft and natural calamities"
      }
    ],
    "exclusions": [
      {
        "title": "Third-party liability",
        "description": "Not included"
      },
      {
        "title": "Drunk driving",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 22,
    "code": "VEHICLE_COMMERCIAL",
    "categoryCode": "VEHICLE",
    "name": "DriveSafe Commercial Vehicle",
    "tagline": "Goods and passenger carriers",
    "description": "Cover for trucks, taxis, buses and goods carriers including own damage and third-party liability.",
    "baseRate": 35.0,
    "minSumInsured": 300000,
    "maxSumInsured": 20000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Goods and passenger vehicles",
      "Paid driver cover",
      "Legal liability to employees"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Own damage",
        "description": "Accident, fire, theft"
      },
      {
        "title": "Third-party liability",
        "description": "As per law"
      },
      {
        "title": "Paid driver",
        "description": "Personal accident cover"
      }
    ],
    "exclusions": [
      {
        "title": "Overloading",
        "description": "Losses due to overloading"
      },
      {
        "title": "Use beyond permit",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 23,
    "code": "VEHICLE_ELECTRIC",
    "categoryCode": "VEHICLE",
    "name": "DriveSafe Electric Vehicle",
    "tagline": "Built for EVs",
    "description": "Comprehensive cover for electric cars and scooters including battery and charger protection.",
    "baseRate": 22.0,
    "minSumInsured": 50000,
    "maxSumInsured": 5000000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Battery protection",
      "Charger cover",
      "Lower TP premium for EVs"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Own damage",
        "description": "Accident, fire, theft"
      },
      {
        "title": "Battery protect",
        "description": "Damage to battery due to water or short circuit"
      },
      {
        "title": "Charger cover",
        "description": "Damage to portable charger and cable"
      }
    ],
    "exclusions": [
      {
        "title": "Battery degradation",
        "description": "Normal wear not covered"
      },
      {
        "title": "Drunk driving",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 24,
    "code": "HOME_STRUCTURE",
    "categoryCode": "HOME",
    "name": "HomeGuard Structure",
    "tagline": "Protect the building",
    "description": "Covers the building structure against fire, lightning, explosion, earthquake, flood, storm and other perils.",
    "baseRate": 0.6,
    "minSumInsured": 1000000,
    "maxSumInsured": 50000000,
    "minTermYears": 1,
    "maxTermYears": 10,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Long-term up to 10 years",
      "Reinstatement value basis",
      "Rent for alternate accommodation"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Fire and lightning",
        "description": "Damage to structure"
      },
      {
        "title": "Earthquake and flood",
        "description": "Natural calamities"
      },
      {
        "title": "Alternate accommodation",
        "description": "Rent while house is repaired"
      }
    ],
    "exclusions": [
      {
        "title": "Wear and tear",
        "description": "Gradual deterioration"
      },
      {
        "title": "Construction defects",
        "description": "Not covered"
      },
      {
        "title": "Unoccupied over 60 days",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 25,
    "code": "HOME_CONTENTS",
    "categoryCode": "HOME",
    "name": "HomeGuard Contents",
    "tagline": "Protect your belongings",
    "description": "Covers furniture, electronics, appliances and valuables against fire, burglary and accidental damage.",
    "baseRate": 1.5,
    "minSumInsured": 100000,
    "maxSumInsured": 5000000,
    "minTermYears": 1,
    "maxTermYears": 5,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Burglary cover",
      "Electronics breakdown",
      "Jewellery add-on"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Burglary and theft",
        "description": "Forcible entry"
      },
      {
        "title": "Electrical breakdown",
        "description": "Appliances and electronics"
      },
      {
        "title": "Fire",
        "description": "Contents damaged by fire"
      }
    ],
    "exclusions": [
      {
        "title": "Theft without forced entry",
        "description": "Not covered"
      },
      {
        "title": "Cash and securities",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 26,
    "code": "HOME_COMPREHENSIVE",
    "categoryCode": "HOME",
    "name": "HomeGuard Comprehensive",
    "tagline": "Structure and contents together",
    "description": "All-in-one cover for structure and contents with public liability and burglary protection.",
    "baseRate": 1.0,
    "minSumInsured": 1000000,
    "maxSumInsured": 100000000,
    "minTermYears": 1,
    "maxTermYears": 10,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Structure + contents",
      "Public liability",
      "Plumbing and electrical breakdown"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Structure",
        "description": "Fire, flood, earthquake, storm"
      },
      {
        "title": "Contents",
        "description": "Burglary, fire, accidental damage"
      },
      {
        "title": "Water leakage",
        "description": "Bursting of pipes and tanks"
      },
      {
        "title": "Public liability",
        "description": "Injury to third parties at home"
      }
    ],
    "exclusions": [
      {
        "title": "Wear and tear",
        "description": "Not covered"
      },
      {
        "title": "War and nuclear perils",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 27,
    "code": "HOME_TENANT",
    "categoryCode": "HOME",
    "name": "HomeGuard Tenant",
    "tagline": "Cover for renters",
    "description": "Protects a tenant's belongings and liability towards the landlord.",
    "baseRate": 2.0,
    "minSumInsured": 100000,
    "maxSumInsured": 2500000,
    "minTermYears": 1,
    "maxTermYears": 3,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Contents cover for renters",
      "Liability to landlord",
      "Portable equipment"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Contents",
        "description": "Fire, burglary, flood"
      },
      {
        "title": "Liability to landlord",
        "description": "Accidental damage to rented property"
      }
    ],
    "exclusions": [
      {
        "title": "Building structure",
        "description": "Owned by landlord, not covered"
      },
      {
        "title": "Wilful damage",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 28,
    "code": "HOME_LANDLORD",
    "categoryCode": "HOME",
    "name": "HomeGuard Landlord",
    "tagline": "Cover for property owners who rent out",
    "description": "Protects the landlord's building, fixtures and loss of rent following an insured event.",
    "baseRate": 0.9,
    "minSumInsured": 1000000,
    "maxSumInsured": 50000000,
    "minTermYears": 1,
    "maxTermYears": 5,
    "minEntryAge": 18,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Loss of rent",
      "Malicious damage by tenant",
      "Fixtures cover"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Structure",
        "description": "Fire, flood, earthquake"
      },
      {
        "title": "Loss of rent",
        "description": "Up to 6 months"
      },
      {
        "title": "Malicious damage",
        "description": "Damage caused by tenant"
      }
    ],
    "exclusions": [
      {
        "title": "Vacant property",
        "description": "Unoccupied over 60 days"
      },
      {
        "title": "Tenant's belongings",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 29,
    "code": "TRAVEL_DOMESTIC",
    "categoryCode": "TRAVEL",
    "name": "JourneyCare Domestic",
    "tagline": "Travel within India",
    "description": "Covers medical emergencies, trip cancellation and baggage loss for travel within India.",
    "baseRate": 0.5,
    "minSumInsured": 100000,
    "maxSumInsured": 1000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 1,
    "maxEntryAge": 80,
    "waitingPeriodDays": 0,
    "features": [
      "Single trip",
      "Hospitalisation in India",
      "Trip cancellation"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Medical emergency",
        "description": "Hospitalisation during the trip"
      },
      {
        "title": "Trip cancellation",
        "description": "Non-refundable bookings"
      },
      {
        "title": "Baggage loss",
        "description": "Checked-in baggage"
      }
    ],
    "exclusions": [
      {
        "title": "Pre-existing conditions",
        "description": "Not covered"
      },
      {
        "title": "Adventure sports",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 30,
    "code": "TRAVEL_INTERNATIONAL",
    "categoryCode": "TRAVEL",
    "name": "JourneyCare International",
    "tagline": "Worldwide travel protection",
    "description": "Single-trip overseas cover for medical emergencies, evacuation, flight delay, passport and baggage loss.",
    "baseRate": 0.35,
    "minSumInsured": 1500000,
    "maxSumInsured": 40000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 1,
    "maxEntryAge": 70,
    "waitingPeriodDays": 0,
    "features": [
      "Cashless overseas hospitals",
      "Schengen compliant",
      "24x7 global assistance"
    ],
    "popular": true,
    "active": true,
    "inclusions": [
      {
        "title": "Medical emergency",
        "description": "Hospitalisation abroad"
      },
      {
        "title": "Emergency evacuation",
        "description": "Medical evacuation to India"
      },
      {
        "title": "Flight delay",
        "description": "Compensation after 6 hours"
      },
      {
        "title": "Passport loss",
        "description": "Cost of duplicate passport"
      }
    ],
    "exclusions": [
      {
        "title": "Pre-existing conditions",
        "description": "Unless life threatening"
      },
      {
        "title": "Travel against medical advice",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 31,
    "code": "TRAVEL_STUDENT",
    "categoryCode": "TRAVEL",
    "name": "JourneyCare Student",
    "tagline": "For students studying abroad",
    "description": "Long-duration cover for students abroad including medical expenses, study interruption and sponsor protection.",
    "baseRate": 0.25,
    "minSumInsured": 2500000,
    "maxSumInsured": 40000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 16,
    "maxEntryAge": 40,
    "waitingPeriodDays": 0,
    "features": [
      "Up to 2 years",
      "Study interruption",
      "Sponsor protection"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Medical expenses",
        "description": "Hospitalisation abroad"
      },
      {
        "title": "Study interruption",
        "description": "Fees for semester lost"
      },
      {
        "title": "Sponsor protection",
        "description": "Fees if sponsor dies"
      }
    ],
    "exclusions": [
      {
        "title": "Pregnancy",
        "description": "Not covered"
      },
      {
        "title": "Mental illness",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 32,
    "code": "TRAVEL_FAMILY",
    "categoryCode": "TRAVEL",
    "name": "JourneyCare Family",
    "tagline": "One policy for the whole family",
    "description": "Family floater travel cover for up to 6 members on the same trip.",
    "baseRate": 0.6,
    "minSumInsured": 1500000,
    "maxSumInsured": 40000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 1,
    "maxEntryAge": 70,
    "waitingPeriodDays": 0,
    "features": [
      "Up to 6 members",
      "Single premium",
      "Child accompaniment"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Medical emergency",
        "description": "For all family members"
      },
      {
        "title": "Trip cancellation",
        "description": "Non-refundable bookings"
      },
      {
        "title": "Baggage loss",
        "description": "Checked-in baggage"
      }
    ],
    "exclusions": [
      {
        "title": "Pre-existing conditions",
        "description": "Not covered"
      },
      {
        "title": "Adventure sports",
        "description": "Not covered"
      }
    ]
  },
  {
    "id": 33,
    "code": "TRAVEL_SENIOR",
    "categoryCode": "TRAVEL",
    "name": "JourneyCare Senior Citizen",
    "tagline": "Travel cover for 61+",
    "description": "Overseas travel cover for senior citizens with cover for pre-existing conditions in life-threatening situations.",
    "baseRate": 0.7,
    "minSumInsured": 1500000,
    "maxSumInsured": 20000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 61,
    "maxEntryAge": 85,
    "waitingPeriodDays": 0,
    "features": [
      "Entry up to 85",
      "Life-threatening PED cover",
      "Home burglary while away"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Medical emergency",
        "description": "Including life-threatening PED"
      },
      {
        "title": "Emergency evacuation",
        "description": "Medical evacuation"
      },
      {
        "title": "Personal accident",
        "description": "Accidental death abroad"
      }
    ],
    "exclusions": [
      {
        "title": "Routine check-ups",
        "description": "Not covered"
      },
      {
        "title": "Co-payment",
        "description": "10% co-payment on medical claims"
      }
    ]
  },
  {
    "id": 34,
    "code": "TRAVEL_BUSINESS",
    "categoryCode": "TRAVEL",
    "name": "JourneyCare Business Multi-trip",
    "tagline": "Frequent business travellers",
    "description": "Annual multi-trip cover for business travellers, each trip up to 45 days.",
    "baseRate": 0.4,
    "minSumInsured": 1500000,
    "maxSumInsured": 40000000,
    "minTermYears": 1,
    "maxTermYears": 1,
    "minEntryAge": 18,
    "maxEntryAge": 70,
    "waitingPeriodDays": 0,
    "features": [
      "Unlimited trips per year",
      "45 days per trip",
      "Business equipment cover"
    ],
    "popular": false,
    "active": true,
    "inclusions": [
      {
        "title": "Medical emergency",
        "description": "Every trip in the year"
      },
      {
        "title": "Flight delay",
        "description": "Compensation after 6 hours"
      },
      {
        "title": "Business equipment",
        "description": "Laptop and equipment loss"
      }
    ],
    "exclusions": [
      {
        "title": "Trips over 45 days",
        "description": "Not covered"
      },
      {
        "title": "Pre-existing conditions",
        "description": "Not covered"
      }
    ]
  }
];
