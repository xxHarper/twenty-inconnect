import { PhoneDisplay } from '@/ui/field/display/components/PhoneDisplay';
import { MultiItemFieldMenuItem } from './MultiItemFieldMenuItem';

type PhonesFieldMenuItemProps = {
  dropdownId: string;
  isDropdownInModal?: boolean;
  onEdit?: () => void;
  onSetAsPrimary?: () => void;
  onDelete?: () => void;
  phone: { number: string; callingCode: string };
  showPrimaryIcon: boolean;
  showSetAsPrimaryButton: boolean;
};

export const PhonesFieldMenuItem = ({
  dropdownId,
  isDropdownInModal,
  onEdit,
  onSetAsPrimary,
  onDelete,
  phone,
  showPrimaryIcon,
  showSetAsPrimaryButton,
}: PhonesFieldMenuItemProps) => {
  return (
    <MultiItemFieldMenuItem
      dropdownId={dropdownId}
      isDropdownInModal={isDropdownInModal}
      value={{ number: phone.number, callingCode: phone.callingCode }}
      onEdit={onEdit}
      onSetAsPrimary={onSetAsPrimary}
      onDelete={onDelete}
      DisplayComponent={PhoneDisplay}
      showPrimaryIcon={showPrimaryIcon}
      showSetAsPrimaryButton={showSetAsPrimaryButton}
    />
  );
};
