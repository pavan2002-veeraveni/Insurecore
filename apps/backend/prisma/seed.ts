import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding InsureCore synthetic database...');

  // Clear existing data in dependency order for idempotent re-seeding
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.notificationTemplate.deleteMany(),
    prisma.backgroundJobRecord.deleteMany(),
    prisma.idempotencyKey.deleteMany(),
    prisma.webhookEvent.deleteMany(),
    prisma.integrationEvent.deleteMany(),
    prisma.paymentReconciliation.deleteMany(),
    prisma.paymentWebhook.deleteMany(),
    prisma.paymentTransaction.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.settlement.deleteMany(),
    prisma.claimStatusHistory.deleteMany(),
    prisma.claimAppeal.deleteMany(),
    prisma.claimDecision.deleteMany(),
    prisma.claimAssessment.deleteMany(),
    prisma.claimAssignment.deleteMany(),
    prisma.claimEvidence.deleteMany(),
    prisma.claimItem.deleteMany(),
    prisma.claim.deleteMany(),
    prisma.policyStatusHistory.deleteMany(),
    prisma.renewal.deleteMany(),
    prisma.endorsement.deleteMany(),
    prisma.policyDocument.deleteMany(),
    prisma.policyCoverage.deleteMany(),
    prisma.insuredParty.deleteMany(),
    prisma.policy.deleteMany(),
    prisma.underwritingDecision.deleteMany(),
    prisma.underwritingReview.deleteMany(),
    prisma.underwritingApplication.deleteMany(),
    prisma.quoteVersion.deleteMany(),
    prisma.quoteItem.deleteMany(),
    prisma.quote.deleteMany(),
    prisma.premiumRuleVersion.deleteMany(),
    prisma.premiumRule.deleteMany(),
    prisma.eligibilityRule.deleteMany(),
    prisma.exclusion.deleteMany(),
    prisma.productCoverage.deleteMany(),
    prisma.coverage.deleteMany(),
    prisma.productVersion.deleteMany(),
    prisma.insuranceProduct.deleteMany(),
    prisma.agentCustomerAssignment.deleteMany(),
    prisma.agent.deleteMany(),
    prisma.customerContact.deleteMany(),
    prisma.customerAddress.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.loginSession.deleteMany(),
    prisma.userRole.deleteMany(),
    prisma.rolePermission.deleteMany(),
    prisma.permission.deleteMany(),
    prisma.role.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  // 1. Roles & Permissions
  const roleDefinitions = [
    { name: 'POLICYHOLDER', description: 'Customer who requests quotes, holds policies, and submits claims' },
    { name: 'AGENT', description: 'Insurance agent managing assigned customer quotes and renewals' },
    { name: 'UNDERWRITER', description: 'Underwriter reviewing risk and approving/rejecting applications' },
    { name: 'CLAIMS_OFFICER', description: 'Claims officer assessing and deciding insurance claims' },
    { name: 'FINANCE_OFFICER', description: 'Finance officer processing settlements and reconciling payments' },
    { name: 'ADMIN', description: 'System administrator managing products, users, and audit logs' },
  ];

  const roles: Record<string, string> = {};
  for (const r of roleDefinitions) {
    const created = await prisma.role.create({ data: r });
    roles[r.name] = created.id;
  }

  const permissionCodes = [
    'quotes:create', 'quotes:read', 'underwriting:decide', 'policies:issue',
    'policies:read', 'claims:submit', 'claims:decide', 'settlements:initiate',
    'settlements:pay', 'products:manage', 'audit:read', 'users:manage',
  ];
  const permissions: Record<string, string> = {};
  for (const code of permissionCodes) {
    const p = await prisma.permission.create({ data: { code, description: `Permission ${code}` } });
    permissions[code] = p.id;
  }

  const rolePermMap: Record<string, string[]> = {
    POLICYHOLDER: ['quotes:create', 'quotes:read', 'policies:issue', 'policies:read', 'claims:submit'],
    AGENT: ['quotes:create', 'quotes:read', 'policies:issue', 'policies:read'],
    UNDERWRITER: ['quotes:read', 'underwriting:decide', 'policies:issue', 'policies:read'],
    CLAIMS_OFFICER: ['policies:read', 'claims:decide', 'settlements:initiate'],
    FINANCE_OFFICER: ['settlements:initiate', 'settlements:pay'],
    ADMIN: permissionCodes,
  };

  for (const [roleName, perms] of Object.entries(rolePermMap)) {
    for (const perm of perms) {
      await prisma.rolePermission.create({
        data: { roleId: roles[roleName], permissionId: permissions[perm] },
      });
    }
  }

  // 2. Users (Synthetic Demo Accounts)
  const passwordHash = await bcrypt.hash('InsureCore!2026', 10);

  const userSeeds = [
    { email: 'policyholder@insurecore.test', firstName: 'Jordan', lastName: 'Mercer', role: 'POLICYHOLDER' },
    { email: 'policyholder2@insurecore.test', firstName: 'Elena', lastName: 'Rostova', role: 'POLICYHOLDER' },
    { email: 'agent@insurecore.test', firstName: 'Marcus', lastName: 'Vance', role: 'AGENT' },
    { email: 'underwriter@insurecore.test', firstName: 'Claire', lastName: 'Sterling', role: 'UNDERWRITER' },
    { email: 'claims@insurecore.test', firstName: 'Devon', lastName: 'Brooks', role: 'CLAIMS_OFFICER' },
    { email: 'finance@insurecore.test', firstName: 'Priya', lastName: 'Nair', role: 'FINANCE_OFFICER' },
    { email: 'admin@insurecore.test', firstName: 'Arthur', lastName: 'Pendleton', role: 'ADMIN' },
  ];

  const users: Record<string, { id: string; email: string }> = {};
  for (const u of userSeeds) {
    const created = await prisma.user.create({
      data: {
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        emailVerified: true,
        isActive: true,
        userRoles: { create: { roleId: roles[u.role] } },
      },
    });
    users[u.email] = { id: created.id, email: created.email };
  }

  // 3. Customers & Agent
  const customer1 = await prisma.customer.create({
    data: {
      userId: users['policyholder@insurecore.test'].id,
      customerNumber: 'CUST-10001',
      dateOfBirth: new Date('1990-05-14T00:00:00.000Z'),
      phone: '+1-555-0101',
      identityStatus: 'VERIFIED',
      identityReference: 'MOCK-KYC-10001',
      riskSegment: 'STANDARD',
      addresses: {
        create: {
          type: 'PRIMARY',
          line1: '742 Evergreen Terrace',
          city: 'Boston',
          state: 'MA',
          postalCode: '02108',
          country: 'US',
          isPrimary: true,
        },
      },
      contacts: {
        create: {
          name: 'Taylor Mercer',
          relation: 'Spouse',
          phone: '+1-555-0199',
          email: 'taylor.mercer@example.test',
        },
      },
    },
  });

  const customer2 = await prisma.customer.create({
    data: {
      userId: users['policyholder2@insurecore.test'].id,
      customerNumber: 'CUST-10002',
      dateOfBirth: new Date('1986-09-22T00:00:00.000Z'),
      phone: '+1-555-0102',
      identityStatus: 'VERIFIED',
      identityReference: 'MOCK-KYC-10002',
      riskSegment: 'LOW',
      addresses: {
        create: {
          type: 'PRIMARY',
          line1: '180 Harbor Way',
          city: 'Seattle',
          state: 'WA',
          postalCode: '98101',
          country: 'US',
          isPrimary: true,
        },
      },
    },
  });

  const agent1 = await prisma.agent.create({
    data: {
      userId: users['agent@insurecore.test'].id,
      agentCode: 'AGT-2001',
      licenseNumber: 'LIC-MA-88921',
      region: 'US-EAST',
      commissionRate: '0.0850',
    },
  });

  await prisma.agentCustomerAssignment.create({
    data: { agentId: agent1.id, customerId: customer1.id, isActive: true },
  });

  // 4. Coverages & Insurance Products
  const covData = [
    { code: 'AUTO_COLLISION', name: 'Auto Collision', description: 'Covers collision damage to insured vehicle', defaultLimit: '50000.00', baseRate: '280.00', isOptional: false },
    { code: 'AUTO_LIABILITY', name: 'Auto Bodily & Property Liability', description: 'Third-party injury and property damage protection', defaultLimit: '100000.00', baseRate: '220.00', isOptional: false },
    { code: 'ROADSIDE_ASSIST', name: '24/7 Roadside Assistance', description: 'Towing, lockout, and emergency roadside dispatch', defaultLimit: '2500.00', baseRate: '45.00', isOptional: true },
    { code: 'HOME_DWELLING', name: 'Dwelling Structure Protection', description: 'Covers residential structure against fire, storm, and theft', defaultLimit: '450000.00', baseRate: '620.00', isOptional: false },
    { code: 'HOME_CONTENTS', name: 'Personal Property Contents', description: 'Covers furniture, electronics, and personal belongings', defaultLimit: '120000.00', baseRate: '180.00', isOptional: true },
    { code: 'HEALTH_INPATIENT', name: 'Inpatient Hospitalization', description: 'Covers surgical and inpatient hospital admissions', defaultLimit: '250000.00', baseRate: '740.00', isOptional: false },
    { code: 'HEALTH_DENTAL', name: 'Dental & Vision Care', description: 'Preventive dental and corrective eyewear benefits', defaultLimit: '5000.00', baseRate: '110.00', isOptional: true },
    { code: 'CYBER_BREACH', name: 'Cyber Breach Response', description: 'Forensics, notification, and incident legal defense', defaultLimit: '500000.00', baseRate: '890.00', isOptional: false },
  ];

  const coverages: Record<string, { id: string; code: string; name: string; defaultLimit: string }> = {};
  for (const c of covData) {
    const created = await prisma.coverage.create({ data: c });
    coverages[c.code] = { id: created.id, code: created.code, name: created.name, defaultLimit: c.defaultLimit };
  }

  const autoProduct = await prisma.insuranceProduct.create({
    data: {
      code: 'AUTO_COMP_V1',
      name: 'Auto Shield Comprehensive',
      category: 'AUTO',
      description: 'Comprehensive personal vehicle coverage with configurable deductible and optional roadside dispatch.',
      basePremium: '420.00',
      minDeductible: '250.00',
      maxDeductible: '2500.00',
      isActive: true,
      versions: { create: { versionNumber: 1, effectiveFrom: new Date('2026-01-01T00:00:00.000Z'), termsSummary: 'Standard 12-month auto terms (Synthetic)' } },
      productCoverages: {
        create: [
          { coverageId: coverages.AUTO_COLLISION.id, limitAmount: '50000.00', isRequired: true },
          { coverageId: coverages.AUTO_LIABILITY.id, limitAmount: '100000.00', isRequired: true },
          { coverageId: coverages.ROADSIDE_ASSIST.id, limitAmount: '2500.00', isRequired: false },
        ],
      },
      exclusions: {
        create: [
          { code: 'EXCL_RACING', title: 'Commercial Racing & Track Events', description: 'Damage occurring during organized racing or speed trials is excluded.' },
          { code: 'EXCL_DUI', title: 'Impaired Operation', description: 'Losses caused while operating a vehicle above legal impairment limits are excluded.' },
        ],
      },
      eligibilityRules: {
        create: {
          ruleCode: 'ELIG_AUTO_AGE',
          ruleVersion: 'v1.1.0',
          conditionJson: { minAge: 18, maxPriorClaims: 5, allowedRegions: ['US-EAST', 'US-WEST', 'US-CENTRAL'] },
          failureCode: 'AUTO_ELIGIBILITY_FAILED',
          failureMessage: 'Applicant must be 18+ with at most 5 prior claims in supported regions.',
          isActive: true,
        },
      },
      premiumRules: {
        create: {
          name: 'Auto Rating Formula',
          description: 'Synthetic decimal rating rule for Auto Shield',
          versions: {
            create: {
              versionTag: 'v1.1.0',
              effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
              formulaConfig: { baseFactor: '1.00', claimSurchargePerPrior: '0.12', deductibleCreditRate: '0.0002' },
              isActive: true,
            },
          },
        },
      },
    },
  });

  const homeProduct = await prisma.insuranceProduct.create({
    data: {
      code: 'HOME_GUARD_V1',
      name: 'HomeGuard Property Protection',
      category: 'PROPERTY',
      description: 'Residential dwelling and personal contents protection against fire, weather, and theft.',
      basePremium: '680.00',
      minDeductible: '500.00',
      maxDeductible: '5000.00',
      isActive: true,
      versions: { create: { versionNumber: 1, effectiveFrom: new Date('2026-01-01T00:00:00.000Z'), termsSummary: 'Standard homeowners HO-3 synthetic form' } },
      productCoverages: {
        create: [
          { coverageId: coverages.HOME_DWELLING.id, limitAmount: '450000.00', isRequired: true },
          { coverageId: coverages.HOME_CONTENTS.id, limitAmount: '120000.00', isRequired: false },
        ],
      },
      exclusions: {
        create: [
          { code: 'EXCL_FLOOD', title: 'External Flood Surge', description: 'Surface floodwater intrusion requires separate flood rider.' },
          { code: 'EXCL_NEGLECT', title: 'Intentional Neglect', description: 'Gradual wear, tear, and deferred maintenance losses are excluded.' },
        ],
      },
    },
  });

  const healthProduct = await prisma.insuranceProduct.create({
    data: {
      code: 'HEALTH_PLUS_V1',
      name: 'VitalCare Health & Wellness',
      category: 'HEALTH',
      description: 'Inpatient medical coverage with optional preventive dental and vision benefits.',
      basePremium: '850.00',
      minDeductible: '250.00',
      maxDeductible: '3000.00',
      isActive: true,
      versions: { create: { versionNumber: 1, effectiveFrom: new Date('2026-01-01T00:00:00.000Z'), termsSummary: 'Annual individual health synthetic plan' } },
      productCoverages: {
        create: [
          { coverageId: coverages.HEALTH_INPATIENT.id, limitAmount: '250000.00', isRequired: true },
          { coverageId: coverages.HEALTH_DENTAL.id, limitAmount: '5000.00', isRequired: false },
        ],
      },
      exclusions: {
        create: [
          { code: 'EXCL_COSMETIC', title: 'Elective Cosmetic Procedures', description: 'Non-medically necessary cosmetic procedures are excluded.' },
        ],
      },
    },
  });

  await prisma.insuranceProduct.create({
    data: {
      code: 'CYBER_ENTERPRISE_V1',
      name: 'CyberShield Commercial',
      category: 'CYBER',
      description: 'Commercial data breach response, forensic investigation, and regulatory defense.',
      basePremium: '1150.00',
      minDeductible: '1000.00',
      maxDeductible: '10000.00',
      isActive: true,
      versions: { create: { versionNumber: 1, effectiveFrom: new Date('2026-01-01T00:00:00.000Z'), termsSummary: 'Commercial cyber synthetic policy' } },
      productCoverages: {
        create: [{ coverageId: coverages.CYBER_BREACH.id, limitAmount: '500000.00', isRequired: true }],
      },
      exclusions: {
        create: [
          { code: 'EXCL_UNPATCHED', title: 'Known Critical Unpatched Systems', description: 'Incidents exploiting disclosed critical vulnerabilities unpatched >90 days.' },
        ],
      },
    },
  });

  // 5. Quotes & Underwriting
  const validUntil = new Date('2027-06-01T00:00:00.000Z');

  const quoteIssued = await prisma.quote.create({
    data: {
      quoteNumber: 'QT-2026-0001',
      customerId: customer1.id,
      productId: autoProduct.id,
      agentId: agent1.id,
      status: 'ISSUED',
      ruleVersion: 'v1.1.0',
      deductible: '500.00',
      termMonths: 12,
      basePremium: '420.00',
      coveragePremium: '500.00',
      adjustmentsTotal: '-35.00',
      totalPremium: '885.00',
      riskProfileJson: { age: 36, region: 'US-EAST', priorClaimsCount: 0, assetValue: 32000, riskTier: 'STANDARD' },
      calculationBreakdown: { ruleVersion: 'v1.1.0', basePremium: '420.00', coveragePremium: '500.00', deductibleCredit: '-35.00', totalPremium: '885.00' },
      eligibilityResult: { eligible: true, reasonCodes: ['ELIGIBLE_STANDARD'] },
      validUntil,
      items: {
        create: [
          { coverageCode: 'AUTO_COLLISION', coverageName: 'Auto Collision', limitAmount: '50000.00', premiumShare: '280.00' },
          { coverageCode: 'AUTO_LIABILITY', coverageName: 'Auto Bodily & Property Liability', limitAmount: '100000.00', premiumShare: '220.00' },
        ],
      },
      versions: {
        create: {
          versionNumber: 1,
          ruleVersion: 'v1.1.0',
          totalPremium: '885.00',
          calculationBreakdown: { ruleVersion: 'v1.1.0', totalPremium: '885.00' },
        },
      },
    },
  });

  await prisma.underwritingApplication.create({
    data: {
      applicationNumber: 'UW-2026-0001',
      quoteId: quoteIssued.id,
      assignedUnderwriterId: users['underwriter@insurecore.test'].id,
      status: 'APPROVED',
      riskScore: 22,
      decisions: {
        create: {
          decidedById: users['underwriter@insurecore.test'].id,
          decision: 'APPROVED',
          reason: 'Clean driving record and verified identity.',
        },
      },
    },
  });

  const quoteApprovedReady = await prisma.quote.create({
    data: {
      quoteNumber: 'QT-2026-0002',
      customerId: customer1.id,
      productId: homeProduct.id,
      agentId: agent1.id,
      status: 'UNDERWRITING_APPROVED',
      ruleVersion: 'v1.1.0',
      deductible: '1000.00',
      termMonths: 12,
      basePremium: '680.00',
      coveragePremium: '800.00',
      adjustmentsTotal: '-60.00',
      totalPremium: '1420.00',
      riskProfileJson: { age: 36, region: 'US-EAST', priorClaimsCount: 0, assetValue: 410000, riskTier: 'LOW' },
      calculationBreakdown: { ruleVersion: 'v1.1.0', basePremium: '680.00', coveragePremium: '800.00', deductibleCredit: '-60.00', totalPremium: '1420.00' },
      eligibilityResult: { eligible: true, reasonCodes: ['ELIGIBLE_STANDARD'] },
      validUntil,
      items: {
        create: [
          { coverageCode: 'HOME_DWELLING', coverageName: 'Dwelling Structure Protection', limitAmount: '450000.00', premiumShare: '620.00' },
          { coverageCode: 'HOME_CONTENTS', coverageName: 'Personal Property Contents', limitAmount: '120000.00', premiumShare: '180.00' },
        ],
      },
    },
  });

  await prisma.underwritingApplication.create({
    data: {
      applicationNumber: 'UW-2026-0002',
      quoteId: quoteApprovedReady.id,
      assignedUnderwriterId: users['underwriter@insurecore.test'].id,
      status: 'APPROVED',
      riskScore: 18,
      decisions: {
        create: {
          decidedById: users['underwriter@insurecore.test'].id,
          decision: 'APPROVED',
          reason: 'Property inspection passed with low risk score.',
        },
      },
    },
  });

  const quotePendingUW = await prisma.quote.create({
    data: {
      quoteNumber: 'QT-2026-0003',
      customerId: customer1.id,
      productId: healthProduct.id,
      status: 'SUBMITTED_FOR_UNDERWRITING',
      ruleVersion: 'v1.1.0',
      deductible: '500.00',
      termMonths: 12,
      basePremium: '850.00',
      coveragePremium: '850.00',
      adjustmentsTotal: '0.00',
      totalPremium: '1700.00',
      riskProfileJson: { age: 36, region: 'US-EAST', priorClaimsCount: 1, assetValue: 250000, riskTier: 'STANDARD' },
      calculationBreakdown: { ruleVersion: 'v1.1.0', basePremium: '850.00', coveragePremium: '850.00', totalPremium: '1700.00' },
      eligibilityResult: { eligible: true, reasonCodes: ['ELIGIBLE_STANDARD'] },
      validUntil,
      items: {
        create: [
          { coverageCode: 'HEALTH_INPATIENT', coverageName: 'Inpatient Hospitalization', limitAmount: '250000.00', premiumShare: '740.00' },
          { coverageCode: 'HEALTH_DENTAL', coverageName: 'Dental & Vision Care', limitAmount: '5000.00', premiumShare: '110.00' },
        ],
      },
    },
  });

  await prisma.underwritingApplication.create({
    data: {
      applicationNumber: 'UW-2026-0003',
      quoteId: quotePendingUW.id,
      assignedUnderwriterId: users['underwriter@insurecore.test'].id,
      status: 'PENDING_REVIEW',
      riskScore: 44,
    },
  });

  // 6. Policies (Active Policy + Expired Policy + Customer2 Policy for IDOR tests)
  const activePolicy = await prisma.policy.create({
    data: {
      policyNumber: 'POL-2026-10001',
      quoteId: quoteIssued.id,
      customerId: customer1.id,
      productId: autoProduct.id,
      agentId: agent1.id,
      status: 'ACTIVE',
      effectiveDate: new Date('2026-01-01T00:00:00.000Z'),
      expirationDate: new Date('2027-12-31T23:59:59.000Z'),
      deductible: '500.00',
      annualPremium: '885.00',
      ruleVersion: 'v1.1.0',
      insuredParties: {
        create: { fullName: 'Jordan Mercer', relationship: 'PRIMARY_INSURED', isPrimary: true },
      },
      coverages: {
        create: [
          { coverageId: coverages.AUTO_COLLISION.id, coverageCode: 'AUTO_COLLISION', limitAmount: '50000.00', deductible: '500.00' },
          { coverageId: coverages.AUTO_LIABILITY.id, coverageCode: 'AUTO_LIABILITY', limitAmount: '100000.00', deductible: '500.00' },
        ],
      },
      documents: {
        create: {
          documentType: 'POLICY_SCHEDULE',
          title: 'Auto Shield Policy Schedule POL-2026-10001',
          storageKey: 'policy-docs/POL-2026-10001-schedule.pdf',
          mimeType: 'application/pdf',
          checksum: 'sha256-seed-pol-10001',
        },
      },
      statusHistory: {
        create: {
          previousStatus: null,
          newStatus: 'ACTIVE',
          reason: 'Initial policy issuance from approved quote QT-2026-0001',
          changedById: users['agent@insurecore.test'].id,
        },
      },
    },
  });

  // Expired policy for Customer 1 (to demonstrate expired policy eligibility check)
  const expiredQuote = await prisma.quote.create({
    data: {
      quoteNumber: 'QT-2025-0099',
      customerId: customer1.id,
      productId: homeProduct.id,
      status: 'ISSUED',
      ruleVersion: 'v1.0.0',
      deductible: '1000.00',
      termMonths: 12,
      basePremium: '680.00',
      coveragePremium: '620.00',
      adjustmentsTotal: '0.00',
      totalPremium: '1300.00',
      riskProfileJson: { age: 35, region: 'US-EAST', priorClaimsCount: 0, assetValue: 350000, riskTier: 'STANDARD' },
      calculationBreakdown: { ruleVersion: 'v1.0.0', totalPremium: '1300.00' },
      eligibilityResult: { eligible: true, reasonCodes: ['ELIGIBLE_STANDARD'] },
      validUntil: new Date('2025-12-31T00:00:00.000Z'),
    },
  });

  await prisma.policy.create({
    data: {
      policyNumber: 'POL-2025-00099',
      quoteId: expiredQuote.id,
      customerId: customer1.id,
      productId: homeProduct.id,
      status: 'EXPIRED',
      effectiveDate: new Date('2025-01-01T00:00:00.000Z'),
      expirationDate: new Date('2025-12-31T23:59:59.000Z'),
      deductible: '1000.00',
      annualPremium: '1300.00',
      ruleVersion: 'v1.0.0',
      insuredParties: { create: { fullName: 'Jordan Mercer', relationship: 'PRIMARY_INSURED', isPrimary: true } },
      coverages: {
        create: [{ coverageId: coverages.HOME_DWELLING.id, coverageCode: 'HOME_DWELLING', limitAmount: '450000.00', deductible: '1000.00' }],
      },
      statusHistory: {
        create: {
          previousStatus: 'ACTIVE',
          newStatus: 'EXPIRED',
          reason: 'Policy term reached expiration date',
          changedById: users['admin@insurecore.test'].id,
        },
      },
    },
  });

  // Customer 2 Active Policy (for IDOR / ownership isolation verification)
  const quoteCust2 = await prisma.quote.create({
    data: {
      quoteNumber: 'QT-2026-0004',
      customerId: customer2.id,
      productId: autoProduct.id,
      status: 'ISSUED',
      ruleVersion: 'v1.1.0',
      deductible: '500.00',
      termMonths: 12,
      basePremium: '420.00',
      coveragePremium: '500.00',
      adjustmentsTotal: '-25.00',
      totalPremium: '895.00',
      riskProfileJson: { age: 40, region: 'US-WEST', priorClaimsCount: 0, assetValue: 40000, riskTier: 'LOW' },
      calculationBreakdown: { ruleVersion: 'v1.1.0', totalPremium: '895.00' },
      eligibilityResult: { eligible: true, reasonCodes: ['ELIGIBLE_STANDARD'] },
      validUntil,
    },
  });

  const policyCust2 = await prisma.policy.create({
    data: {
      policyNumber: 'POL-2026-20001',
      quoteId: quoteCust2.id,
      customerId: customer2.id,
      productId: autoProduct.id,
      status: 'ACTIVE',
      effectiveDate: new Date('2026-02-01T00:00:00.000Z'),
      expirationDate: new Date('2027-02-01T23:59:59.000Z'),
      deductible: '500.00',
      annualPremium: '895.00',
      ruleVersion: 'v1.1.0',
      insuredParties: { create: { fullName: 'Elena Rostova', relationship: 'PRIMARY_INSURED', isPrimary: true } },
      coverages: {
        create: [{ coverageId: coverages.AUTO_COLLISION.id, coverageCode: 'AUTO_COLLISION', limitAmount: '50000.00', deductible: '500.00' }],
      },
    },
  });

  // 7. Claims, Evidence, Assessments, Appeals, Settlements, Payments
  const claimUnderReview = await prisma.claim.create({
    data: {
      claimNumber: 'CLM-2026-0001',
      policyId: activePolicy.id,
      customerId: customer1.id,
      claimType: 'AUTO_COLLISION',
      status: 'UNDER_REVIEW',
      incidentDate: new Date('2026-10-10T14:20:00.000Z'),
      incidentLocation: 'Cambridge, MA',
      description: 'Minor front fender collision at intersection.',
      claimedAmount: '4200.00',
      eligibleAmount: '3700.00',
      deductibleApplied: '500.00',
      submittedAt: new Date('2026-10-11T09:00:00.000Z'),
      items: {
        create: [
          { title: 'Front Bumper & Fender Repair', category: 'BODYWORK', claimedAmount: '3400.00' },
          { title: 'Headlight Assembly Replacement', category: 'PARTS', claimedAmount: '800.00' },
        ],
      },
      evidence: {
        create: {
          uploadedById: users['policyholder@insurecore.test'].id,
          fileName: 'repair_estimate.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 42100,
          storageKey: 'seed/CLM-2026-0001-estimate.pdf',
          checksum: 'sha256-seed-claim-1',
          scanStatus: 'CLEAN',
        },
      },
      assignments: {
        create: { officerId: users['claims@insurecore.test'].id, isActive: true },
      },
      statusHistory: {
        createMany: {
          data: [
            { previousStatus: null, newStatus: 'SUBMITTED', actorId: users['policyholder@insurecore.test'].id, reason: 'Initial submission' },
            { previousStatus: 'SUBMITTED', newStatus: 'VALIDATING', actorId: users['claims@insurecore.test'].id, reason: 'Policy & completeness validated' },
            { previousStatus: 'VALIDATING', newStatus: 'UNDER_REVIEW', actorId: users['claims@insurecore.test'].id, reason: 'Assigned to Claims Officer' },
          ],
        },
      },
    },
  });

  const claimApproved = await prisma.claim.create({
    data: {
      claimNumber: 'CLM-2026-0002',
      policyId: activePolicy.id,
      customerId: customer1.id,
      claimType: 'AUTO_COLLISION',
      status: 'APPROVED',
      incidentDate: new Date('2026-09-05T11:00:00.000Z'),
      incidentLocation: 'Boston, MA',
      description: 'Side mirror and door panel scratch from hit-and-run while parked.',
      claimedAmount: '2500.00',
      eligibleAmount: '2000.00',
      approvedAmount: '2000.00',
      deductibleApplied: '500.00',
      submittedAt: new Date('2026-09-06T08:00:00.000Z'),
      evidence: {
        create: {
          uploadedById: users['policyholder@insurecore.test'].id,
          fileName: 'police_report.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 18500,
          storageKey: 'seed/CLM-2026-0002-police.pdf',
          checksum: 'sha256-seed-claim-2',
          scanStatus: 'CLEAN',
        },
      },
      assessments: {
        create: {
          assessorId: users['claims@insurecore.test'].id,
          findings: 'Verified repair invoice and police incident number.',
          recommendedAmount: '2000.00',
          coverageVerified: true,
          fraudRiskFlag: false,
        },
      },
      decisions: {
        create: {
          decidedById: users['claims@insurecore.test'].id,
          decision: 'APPROVED',
          reason: 'Approved up to verified repair cost minus $500 deductible.',
          approvedAmount: '2000.00',
        },
      },
      statusHistory: {
        createMany: {
          data: [
            { previousStatus: null, newStatus: 'SUBMITTED', actorId: users['policyholder@insurecore.test'].id, reason: 'Initial submission' },
            { previousStatus: 'SUBMITTED', newStatus: 'UNDER_REVIEW', actorId: users['claims@insurecore.test'].id, reason: 'Assigned for review' },
            { previousStatus: 'UNDER_REVIEW', newStatus: 'APPROVED', actorId: users['claims@insurecore.test'].id, reason: 'Approved after verification' },
          ],
        },
      },
    },
  });

  const claimSettled = await prisma.claim.create({
    data: {
      claimNumber: 'CLM-2026-0003',
      policyId: activePolicy.id,
      customerId: customer1.id,
      claimType: 'AUTO_LIABILITY',
      status: 'SETTLED',
      incidentDate: new Date('2026-07-18T16:45:00.000Z'),
      incidentLocation: 'Somerville, MA',
      description: 'Mailbox & curb property damage settlement.',
      claimedAmount: '1800.00',
      eligibleAmount: '1300.00',
      approvedAmount: '1300.00',
      deductibleApplied: '500.00',
      submittedAt: new Date('2026-07-19T10:00:00.000Z'),
      closedAt: new Date('2026-07-25T15:30:00.000Z'),
      evidence: {
        create: {
          uploadedById: users['policyholder@insurecore.test'].id,
          fileName: 'property_invoice.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 12400,
          storageKey: 'seed/CLM-2026-0003-invoice.pdf',
          checksum: 'sha256-seed-claim-3',
          scanStatus: 'CLEAN',
        },
      },
    },
  });

  const settlement1 = await prisma.settlement.create({
    data: {
      settlementNumber: 'STL-2026-0001',
      claimId: claimSettled.id,
      settlementAmount: '1300.00',
      payeeName: 'Jordan Mercer',
      payeeAccountRef: 'SANDBOX-ACCT-10001',
      status: 'COMPLETED',
      initiatedById: users['claims@insurecore.test'].id,
      settledAt: new Date('2026-07-25T15:30:00.000Z'),
    },
  });

  const payment1 = await prisma.payment.create({
    data: {
      paymentNumber: 'PAY-2026-0001',
      settlementId: settlement1.id,
      amount: '1300.00',
      currency: 'USD',
      paymentMethod: 'ACH_SANDBOX',
      providerRef: 'SBX-TXN-90001',
      idempotencyKey: 'seed-payment-stl-2026-0001',
      status: 'SUCCEEDED',
      transactions: {
        create: {
          transactionType: 'DISBURSEMENT',
          amount: '1300.00',
          status: 'SUCCEEDED',
          providerPayload: { gateway: 'sandbox', cleared: true },
        },
      },
    },
  });

  await prisma.paymentReconciliation.create({
    data: {
      paymentId: payment1.id,
      expectedAmount: '1300.00',
      settledAmount: '1300.00',
      status: 'MATCHED',
      discrepancy: '0.00',
      reconciledById: users['finance@insurecore.test'].id,
    },
  });

  // Rejected claim available for Appeal testing
  await prisma.claim.create({
    data: {
      claimNumber: 'CLM-2026-0004',
      policyId: activePolicy.id,
      customerId: customer1.id,
      claimType: 'AUTO_COLLISION',
      status: 'REJECTED',
      incidentDate: new Date('2026-08-12T09:15:00.000Z'),
      incidentLocation: 'Worcester, MA',
      description: 'Aftermarket rim damage claim.',
      claimedAmount: '1900.00',
      eligibleAmount: '0.00',
      deductibleApplied: '500.00',
      submittedAt: new Date('2026-08-13T10:00:00.000Z'),
      decisions: {
        create: {
          decidedById: users['claims@insurecore.test'].id,
          decision: 'REJECTED',
          reason: 'Insufficient repair invoice and aftermarket wheel coverage verification needed.',
        },
      },
    },
  });

  // Customer 2 Claim (for IDOR protection verification)
  await prisma.claim.create({
    data: {
      claimNumber: 'CLM-2026-2001',
      policyId: policyCust2.id,
      customerId: customer2.id,
      claimType: 'AUTO_COLLISION',
      status: 'UNDER_REVIEW',
      incidentDate: new Date('2026-10-20T12:00:00.000Z'),
      incidentLocation: 'Seattle, WA',
      description: 'Windshield crack from highway debris.',
      claimedAmount: '950.00',
      submittedAt: new Date('2026-10-21T08:00:00.000Z'),
      evidence: {
        create: {
          uploadedById: users['policyholder2@insurecore.test'].id,
          fileName: 'windshield_photo.png',
          mimeType: 'image/png',
          sizeBytes: 8400,
          storageKey: 'seed/CLM-2026-2001-photo.png',
          checksum: 'sha256-seed-claim-cust2',
          scanStatus: 'CLEAN',
        },
      },
    },
  });

  // 8. Endorsement, Notification & Audit Log Seeds
  await prisma.endorsement.create({
    data: {
      endorsementNumber: 'END-2026-0001',
      policyId: activePolicy.id,
      endorsementType: 'ADD_COVERAGE',
      description: 'Add 24/7 Roadside Assistance rider',
      requestedChanges: { coverageCode: 'ROADSIDE_ASSIST' },
      premiumDelta: '45.00',
      status: 'PENDING',
    },
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: users['policyholder@insurecore.test'].id,
        channel: 'IN_APP',
        title: 'Claim CLM-2026-0002 Approved',
        message: 'Your collision claim CLM-2026-0002 has been approved for $2,000.00.',
      },
      {
        userId: users['policyholder@insurecore.test'].id,
        channel: 'IN_APP',
        title: 'Quote QT-2026-0002 Ready for Issuance',
        message: 'Underwriting approved your HomeGuard quote QT-2026-0002. You can now issue the policy.',
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      actorId: users['admin@insurecore.test'].id,
      actorRole: 'ADMIN',
      action: 'SYSTEM_SEED_COMPLETED',
      entityType: 'SYSTEM',
      entityId: '00000000-0000-0000-0000-000000000000',
      newState: { seeded: true, products: 4, policies: 3, claims: 5 },
      requestId: 'seed-init-001',
      reason: 'Synthetic initial dataset loaded',
    },
  });

  console.log('InsureCore synthetic seed complete.');
  console.log(`Seeded claimUnderReview=${claimUnderReview.claimNumber}, claimApproved=${claimApproved.claimNumber}`);
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
