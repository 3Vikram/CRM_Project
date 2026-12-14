export const crmFormTabBaseClass = 'transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7663A8]';

export const getCrmFormTabStateClass = (isActive: boolean) => (
  isActive
    ? 'border-[#456B94] bg-[#456B94] text-white shadow-sm'
    : 'border-[#EFECE5] bg-[#F8F7F3] text-slate-700 hover:bg-[#F2EFE8]'
);
