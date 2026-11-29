import React, { useId } from 'react';
import Button from 'antd/es/button';
import Dropdown from 'antd/es/dropdown';
import Modal from 'antd/es/modal';
import Select from 'antd/es/select';
import PlusOutlined from '@ant-design/icons/PlusOutlined';
import EditOutlined from '@ant-design/icons/EditOutlined';
import BarChartOutlined from '@ant-design/icons/BarChartOutlined';
import DownloadOutlined from '@ant-design/icons/DownloadOutlined';
import FilePdfOutlined from '@ant-design/icons/FilePdfOutlined';
import ReloadOutlined from '@ant-design/icons/ReloadOutlined';
import EllipsisOutlined from '@ant-design/icons/EllipsisOutlined';
import GiftOutlined from '@ant-design/icons/GiftOutlined';
import SmileOutlined from '@ant-design/icons/SmileOutlined';
import SwapOutlined from '@ant-design/icons/SwapOutlined';
import UserInterface from '../../interfaces/UserInterface';
import { useTrollMode } from '../../utils/useTrollMode';
import styles from './styles.module.scss';
import confirmationStyles from '../../confirmationModal.module.scss';

interface CollectionActionsProps {
  currentUser: UserInterface;
  users: UserInterface[];
  onCreate: () => void;
  onEditMechanics: () => void;
  onSwitchUser: (user: UserInterface) => void;
  onReload: () => void;
  onDownload?: () => void;
  onDownloadPdf?: () => void;
  onShowStats?: () => void;
  onOpenSamplePack?: () => void;
  onOpenDraftSimulator?: () => void;
  statsExpanded?: boolean;
  mobile?: boolean;
}

const CollectionActions = ({
  currentUser,
  users,
  onCreate,
  onEditMechanics,
  onSwitchUser,
  onReload,
  onDownload,
  onDownloadPdf,
  onShowStats,
  onOpenSamplePack,
  onOpenDraftSimulator,
  statsExpanded = false,
  mobile = false,
}: CollectionActionsProps) => {
  const [trollMode, setTrollMode] = useTrollMode();
  const userId = useId();
  const availableUsers = users.filter(user => user.name !== 'ADMIN');
  const items = [
    ...(onDownload
      ? [{ key: 'json', label: 'Download JSON', icon: <DownloadOutlined />, onClick: onDownload }]
      : []),
    ...(onDownloadPdf
      ? [
          {
            key: 'pdf',
            label: 'Download PDF (A4 print sheets)',
            icon: <FilePdfOutlined />,
            onClick: onDownloadPdf,
          },
        ]
      : []),
    { key: 'reload', label: 'Reload collection', icon: <ReloadOutlined />, onClick: onReload },
    {
      key: 'troll-mode',
      label: trollMode ? 'Turn off troll mode' : 'Turn on troll mode',
      icon: <SmileOutlined />,
      onClick: () => setTrollMode(!trollMode),
    },
  ];

  return (
    <div
      className={`${styles.actions} ${mobile ? styles.mobile : ''}`}
      role="group"
      aria-label="Collection actions"
    >
      <Button
        className={styles.createButton}
        type="primary"
        icon={<PlusOutlined />}
        aria-label="Create card"
        onClick={onCreate}
      >
        Create card
      </Button>
      <Button
        className={styles.mechanicsButton}
        icon={<EditOutlined />}
        aria-label="Edit mechanics"
        onClick={onEditMechanics}
      >
        Edit mechanics
      </Button>
      {onOpenSamplePack && (
        <Button
          className={styles.samplePackButton}
          icon={<GiftOutlined />}
          onClick={onOpenSamplePack}
        >
          Open sample pack
        </Button>
      )}
      {onOpenDraftSimulator && (
        <Button className={styles.samplePackButton} onClick={onOpenDraftSimulator}>
          Draft simulator
        </Button>
      )}
      {onShowStats && (
        <Button
          className={styles.mechanicsButton}
          icon={<BarChartOutlined />}
          aria-label="Stats"
          aria-expanded={statsExpanded}
          onClick={onShowStats}
        >
          Stats
        </Button>
      )}
      <div className={styles.accountRow}>
        <span className={styles.userAvatar} aria-hidden="true">
          {currentUser.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part[0])
            .join('')
            .toUpperCase()}
        </span>
        <div className={styles.userPicker}>
          <label htmlFor={userId}>Current user</label>
          <Select
            id={userId}
            className={styles.userSelect}
            aria-label="Switch current user"
            title={currentUser.name}
            value={currentUser.uuid}
            onChange={(uuid: string) => {
              const nextUser = availableUsers.find(user => user.uuid === uuid);
              if (!nextUser || nextUser.uuid === currentUser.uuid) return;
              Modal.confirm({
                title: 'Switch user?',
                content: `You’ll switch the active collection to ${nextUser.name}.`,
                icon: <SwapOutlined />,
                className: confirmationStyles.confirmationModal,
                okText: 'Yes, switch user',
                cancelText: 'Cancel',
                onOk: () => onSwitchUser(nextUser),
              });
            }}
            options={[
              ...(!availableUsers.some(user => user.uuid === currentUser.uuid)
                ? [{ value: currentUser.uuid, label: currentUser.name }]
                : []),
              ...availableUsers.map(user => ({ value: user.uuid, label: user.name })),
            ]}
          />
        </div>
        <Dropdown trigger={['click']} menu={{ items }}>
          <Button
            type="text"
            className={styles.moreActions}
            aria-label="More collection actions"
            icon={<EllipsisOutlined />}
          />
        </Dropdown>
      </div>
    </div>
  );
};

export default CollectionActions;
