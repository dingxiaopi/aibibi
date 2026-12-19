import * as React from "react";
import { RequestError } from "@/components/request-error";
import { EN } from "../lib/i18n";

/** Keeps the site frame usable when a page's chunk cannot be loaded; "try again" reloads the page. */
export class PageBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <RequestError
        message={
          EN
            ? "This page could not be loaded. Check your connection and try again."
            : "页面加载失败，请检查网络后重试。"
        }
        retry={() => location.reload()}
      />
    );
  }
}
