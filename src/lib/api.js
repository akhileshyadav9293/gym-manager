/**
 * Frontend-only API compatibility layer.
 * All reads and writes are persisted in localStorage; no network API is used.
 */
import {
  localGetAuthStatus,
  localSetupAuth,
  localLoginAuth,
  localLogoutAuth,
  localGetGymResource,
  localAddGymResource,
  localUpdateGymResource,
  localDeleteGymResource,
  localGetGymDashboard,
  localGetGymMembers,
  localGetGymMemberStats,
  localGetGymMember,
  localCreateGymMember,
  localUpdateGymMember,
  localChangeGymMemberStatus,
  localArchiveGymMember,
  localRenewGymMember,
  localGetMembershipPlans,
  localGetMembershipPlanStats,
  localGetMembershipBillingDues,
  localGetMembershipPlan,
  localCreateMembershipPlan,
  localUpdateMembershipPlan,
  localDuplicateMembershipPlan,
  localChangeMembershipPlanStatus,
  localArchiveMembershipPlan,
  localGetMemberMemberships,
  localAssignMemberMembership,
  localGetGymMembership,
  localChangeGymMembershipStatus,
  localAddGymMembershipPayment,
  localGetExpiringMemberships,
  localGetDietPlans,
  localCreateDietPlan,
  localUpdateDietPlan,
  localArchiveDietPlan,
  localGetMemberDietPlans,
  localAssignMemberDietPlan,
  localGetStaff,
  localGetStaffRoles,
  localSeedRoleDemoAccounts,
  localCreateStaff,
  localUpdateStaff,
  localDeleteStaff,
  localSendStaffCredentialEmail,
  localGetStaffCollection,
  localCreateStaffCollection,
  localUpdateStaffCollection,
  localDeleteStaffCollection,
  localGetAttendance,
  localGetAttendanceStats,
  localGetTodayAttendance,
  localGetAttendanceHistory,
  localGetAttendanceReports,
  localGetMemberAttendance,
  localCheckInMember,
  localCheckOutMember,
  localScanMemberQr,
  localGenerateMemberQr,
  localGetAttendanceCsv,
  localDownloadAttendanceCsv,
  localGetCustomers,
  localGetCustomerById,
  localQueryCustomers,
  localGetCustomerStats,
  localAddCustomer,
  localUpdateCustomer,
  localDeleteCustomer,
  localToggleCustomerStatus,
  localGetDeliveriesByDate,
  localSaveDeliveriesByDate,
  localGetDeliveriesForMonth,
  localGetExpenses,
  localAddExpense,
  localUpdateExpense,
  localDeleteExpense,
  localGetPayments,
  localGetPaymentsByCustomer,
  localAddPayment,
  localGetSmsConfig,
  localSaveSmsConfig,
  localSendDirectSms,
} from './localApi';

export const apiGetAuthStatus = localGetAuthStatus;
export const apiSetupAuth = localSetupAuth;
export const apiLoginAuth = localLoginAuth;
export const apiLogoutAuth = localLogoutAuth;
export const apiGetGymResource = localGetGymResource;
export const apiAddGymResource = localAddGymResource;
export const apiUpdateGymResource = localUpdateGymResource;
export const apiDeleteGymResource = localDeleteGymResource;
export const apiGetGymDashboard = localGetGymDashboard;
export const apiGetGymMembers = localGetGymMembers;
export const apiGetGymMemberStats = localGetGymMemberStats;
export const apiGetGymMember = localGetGymMember;
export const apiCreateGymMember = localCreateGymMember;
export const apiUpdateGymMember = localUpdateGymMember;
export const apiChangeGymMemberStatus = localChangeGymMemberStatus;
export const apiArchiveGymMember = localArchiveGymMember;
export const apiRenewGymMember = localRenewGymMember;
export const apiGetMembershipPlans = localGetMembershipPlans;
export const apiGetMembershipPlanStats = localGetMembershipPlanStats;
export const apiGetMembershipBillingDues = localGetMembershipBillingDues;
export const apiGetMembershipPlan = localGetMembershipPlan;
export const apiCreateMembershipPlan = localCreateMembershipPlan;
export const apiUpdateMembershipPlan = localUpdateMembershipPlan;
export const apiDuplicateMembershipPlan = localDuplicateMembershipPlan;
export const apiChangeMembershipPlanStatus = localChangeMembershipPlanStatus;
export const apiArchiveMembershipPlan = localArchiveMembershipPlan;
export const apiGetMemberMemberships = localGetMemberMemberships;
export const apiAssignMemberMembership = localAssignMemberMembership;
export const apiGetGymMembership = localGetGymMembership;
export const apiChangeGymMembershipStatus = localChangeGymMembershipStatus;
export const apiAddGymMembershipPayment = localAddGymMembershipPayment;
export const apiGetExpiringMemberships = localGetExpiringMemberships;
export const apiGetGymDietPlans = localGetDietPlans;
export const apiCreateGymDietPlan = localCreateDietPlan;
export const apiUpdateGymDietPlan = localUpdateDietPlan;
export const apiArchiveGymDietPlan = localArchiveDietPlan;
export const apiGetMemberDietPlans = localGetMemberDietPlans;
export const apiAssignMemberDietPlan = localAssignMemberDietPlan;
export const apiGetStaff = localGetStaff;
export const apiGetStaffRoles = localGetStaffRoles;
export const apiSeedRoleDemoAccounts = localSeedRoleDemoAccounts;
export const apiCreateStaff = localCreateStaff;
export const apiUpdateStaff = localUpdateStaff;
export const apiDeleteStaff = localDeleteStaff;
export const apiSendStaffCredentialEmail = localSendStaffCredentialEmail;
export const apiGetStaffAttendance = () => localGetStaffCollection('attendance');
export const apiCheckInStaff = staffId => localCreateStaffCollection('attendance', { staffId, date: new Date().toISOString() });
export const apiCheckOutStaff = recordId => localUpdateStaffCollection('attendance', recordId, { checkedOutAt: new Date().toISOString() });
export const apiGetStaffLeaveRequests = () => localGetStaffCollection('leave-requests');
export const apiCreateStaffLeaveRequest = data => localCreateStaffCollection('leave-requests', data);
export const apiReviewStaffLeaveRequest = (recordId, status) => localUpdateStaffCollection('leave-requests', recordId, { status });
export const apiGetStaffPayroll = () => localGetStaffCollection('payroll');
export const apiCreateStaffPayroll = data => localCreateStaffCollection('payroll', data);
export const apiMarkStaffPayrollPaid = recordId => localUpdateStaffCollection('payroll', recordId, { status: 'paid' });
export const apiGetStaffShifts = () => localGetStaffCollection('shifts');
export const apiCreateStaffShift = data => localCreateStaffCollection('shifts', data);
export const apiDeleteStaffShift = recordId => localDeleteStaffCollection('shifts', recordId);
export const apiGetAttendance = localGetAttendance;
export const apiGetAttendanceStats = localGetAttendanceStats;
export const apiGetTodayAttendance = localGetTodayAttendance;
export const apiGetAttendanceHistory = localGetAttendanceHistory;
export const apiGetAttendanceReports = localGetAttendanceReports;
export const apiGetMemberAttendance = localGetMemberAttendance;
export const apiCheckInMember = localCheckInMember;
export const apiCheckOutMember = localCheckOutMember;
export const apiScanMemberQr = localScanMemberQr;
export const apiGenerateMemberQr = localGenerateMemberQr;
export const apiGetAttendanceCsv = localGetAttendanceCsv;
export const apiDownloadAttendanceCsv = localDownloadAttendanceCsv;
export const apiGetCustomers = localGetCustomers;
export const apiGetCustomerById = localGetCustomerById;
export const apiQueryCustomers = localQueryCustomers;
export const apiGetCustomerStats = localGetCustomerStats;
export const apiAddCustomer = localAddCustomer;
export const apiUpdateCustomer = localUpdateCustomer;
export const apiDeleteCustomer = localDeleteCustomer;
export const apiToggleCustomerStatus = localToggleCustomerStatus;
export const apiGetDeliveriesByDate = localGetDeliveriesByDate;
export const apiSaveDeliveriesByDate = localSaveDeliveriesByDate;
export const apiGetDeliveriesForMonth = localGetDeliveriesForMonth;
export const apiGetExpenses = localGetExpenses;
export const apiAddExpense = localAddExpense;
export const apiUpdateExpense = localUpdateExpense;
export const apiDeleteExpense = localDeleteExpense;
export const apiGetPayments = localGetPayments;
export const apiGetPaymentsByCustomer = localGetPaymentsByCustomer;
export const apiAddPayment = localAddPayment;
export const apiResetAuth = () => Promise.resolve({ success: true });
export const apiGetSmsConfig = localGetSmsConfig;
export const apiSaveSmsConfig = localSaveSmsConfig;
export const apiSendDirectSms = localSendDirectSms;
