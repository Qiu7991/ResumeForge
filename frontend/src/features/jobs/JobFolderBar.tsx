// SPDX-License-Identifier: Apache-2.0
import { EllipsisOutlined, FolderOutlined, PlusOutlined } from "@ant-design/icons";
import { App, Button, Dropdown, Form, Input, Modal, Space } from "antd";
import { useState } from "react";
import { ApiError } from "../../api/client";
import {
  createJobFolder,
  deleteJobFolder,
  renameJobFolder,
  reorderJobFolders,
  type JobFolder,
  type JobFolders,
} from "../../api/jobFolders";
import ErrorState from "../../components/common/ErrorState";
import { t } from "../../i18n";
import { useLocale } from "../../i18n/i18nContext";
import { useJobFolderDrop } from "./useJobFolderDrop";
import "./jobFolderBarStyles.css";

interface Props {
  data?: JobFolders;
  error: string;
  loading: boolean;
  disabled?: boolean;
  selected?: number;
  onSelect: (id?: number) => void;
  onChanged: (data: JobFolders, deletedId?: number) => void;
  onRetry: () => void;
}

export default function JobFolderBar({
  data,
  error,
  loading,
  disabled,
  selected,
  onSelect,
  onChanged,
  onRetry,
}: Props) {
  useLocale();
  const { message, modal } = App.useApp();
  const [editing, setEditing] = useState<JobFolder | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const folders = data?.items ?? [];
  const dropProps = useJobFolderDrop(!!disabled || busy || loading);

  const apply = async (write: () => Promise<JobFolders>, deletedId?: number) => {
    setBusy(true);
    try {
      onChanged(await write(), deletedId);
      setEditing(null);
    } catch (err) {
      message.error(
        t(
          err instanceof ApiError && err.status === 409
            ? "jobFolders.nameExists"
            : "jobFolders.saveFailed",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const shift = (index: number, offset: -1 | 1) => {
    const ids = folders.map(({ id }) => id);
    const next = index + offset;
    [ids[index], ids[next]] = [ids[next], ids[index]];
    void apply(() => reorderJobFolders(ids));
  };

  const remove = (folder: JobFolder) => {
    modal.confirm({
      title: t("jobFolders.deleteTitle", { name: folder.name }),
      content: t("jobFolders.deleteBody"),
      okText: t("jobFolders.delete"),
      cancelText: t("common.action.cancel"),
      okButtonProps: { danger: true },
      onOk: () => apply(() => deleteJobFolder(folder.id), folder.id),
    });
  };

  const filter = (label: string, count?: number, id?: number) => (
    <Button
      {...(id !== undefined && dropProps(id === 0 ? null : id))}
      size="small"
      shape="round"
      title={label}
      type={selected === id ? "primary" : "default"}
      aria-pressed={selected === id}
      disabled={disabled || undefined}
      onClick={() => {
        if (selected !== id) onSelect(id);
      }}
    >
      <span className="job-folder-label">{label}</span>
      {count !== undefined && <span className="job-folder-count">({count})</span>}
    </Button>
  );

  return (
    <div className="job-folder-bar" role="group" aria-label={t("jobFolders.label")}>
      {filter(t("jobFolders.all"), data?.all_count)}
      {filter(t("jobFolders.uncategorized"), data?.uncategorized_count, 0)}
      {folders.map((folder, index) => (
        <Space.Compact key={folder.id} size="small" className="job-folder-pill">
          {filter(folder.name, folder.job_count, folder.id)}
          <Dropdown
            trigger={["click"]}
            destroyOnHidden
            menu={{
              items: [
                { key: "rename", label: t("jobFolders.rename"), onClick: () => setEditing(folder) },
                {
                  key: "left",
                  label: t("jobFolders.moveLeft"),
                  disabled: index === 0,
                  onClick: () => shift(index, -1),
                },
                {
                  key: "right",
                  label: t("jobFolders.moveRight"),
                  disabled: index === folders.length - 1,
                  onClick: () => shift(index, 1),
                },
                {
                  key: "delete",
                  label: t("jobFolders.delete"),
                  danger: true,
                  onClick: () => remove(folder),
                },
              ],
            }}
          >
            <Button
              shape="round"
              aria-label={t("jobFolders.manage", { name: folder.name })}
              icon={<EllipsisOutlined />}
              disabled={disabled || busy || undefined}
            />
          </Dropdown>
        </Space.Compact>
      ))}
      <Button
        size="small"
        shape="round"
        type="dashed"
        icon={<PlusOutlined />}
        disabled={disabled || busy || loading || undefined}
        onClick={() => setEditing("new")}
      >
        {t("jobFolders.create")}
      </Button>
      {error && <ErrorState description={t("jobFolders.loadFailed")} onRetry={onRetry} />}
      {editing && (
        <FolderNameDialog
          folder={editing === "new" ? undefined : editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={(name) =>
            apply(() =>
              editing === "new" ? createJobFolder(name) : renameJobFolder(editing.id, name),
            )
          }
        />
      )}
    </div>
  );
}

function FolderNameDialog({
  folder,
  busy,
  onClose,
  onSave,
}: {
  folder?: JobFolder;
  busy: boolean;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  useLocale();
  const [form] = Form.useForm<{ name: string }>();
  return (
    <Modal
      open
      title={t(folder ? "jobFolders.renameTitle" : "jobFolders.create")}
      onCancel={() => {
        if (!busy) onClose();
      }}
      onOk={() => form.submit()}
      okText={t(folder ? "jobFolders.saveName" : "jobFolders.create")}
      cancelText={t("common.action.cancel")}
      confirmLoading={busy}
      mask={{ closable: false }}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ name: folder?.name ?? "" }}
        onFinish={({ name }) => {
          if (!busy) void onSave(name.trim());
        }}
      >
        <Form.Item
          name="name"
          label={t("jobFolders.name")}
          rules={[{ required: true, whitespace: true, message: t("jobFolders.nameRequired") }]}
        >
          <Input maxLength={64} prefix={<FolderOutlined />} disabled={busy || undefined} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
