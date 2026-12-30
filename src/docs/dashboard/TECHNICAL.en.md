# Dashboard

The dashboard keeps the digital clock and date active.

## Interfaces

The Dashboard mounts at `/dashboard` and uses Page Composer to render its cards.

## Configuration

Page Composer stores arrangement preferences under `dashboard-layout`. The default arrangement applies when the account has no saved layout.

## Behavior

Each visible clock refreshes once per second using your current timezone and time-format preferences. Rearranging cards or changing screen size keeps one live clock per display. Hiding a clock or leaving the dashboard stops its updates; showing it again starts a fresh display. When browser history restores the Dashboard, visible clocks start updating with the restored page.

## Security

Each dashboard arrangement is saved for the signed-in account. Widget access follows the supplying component’s permissions.

## Reference

[Dashboard](/dashboard) · [Page Composer](/docs/page-composer)
