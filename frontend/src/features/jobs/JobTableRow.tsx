// SPDX-License-Identifier: Apache-2.0
import { useContext, type ComponentPropsWithRef } from "react";
import { RowContextMenu } from "../../components/common/RowActions";
import { jobRowMenuGroups } from "../context-menu/rowMenuGroups";
import { JobTableRowContext } from "./jobTableRowContext";

type Props = ComponentPropsWithRef<"tr"> & { "data-row-key"?: string | number };

export default function JobTableRow(props: Props) {
  const context = useContext(JobTableRowContext);
  const job = context?.jobsByKey.get(String(props["data-row-key"]));
  if (!context || context.batchBusy || !job) return <tr {...props} />;

  return (
    <RowContextMenu
      items={context.menuActions(job)}
      adaptive
      groups={jobRowMenuGroups()}
      menuClassName="rf-jobs-row-menu"
    >
      <tr {...props} />
    </RowContextMenu>
  );
}
