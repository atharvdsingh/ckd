import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.renalcare.pdtracker",
  appName: "PD & Kidney Care Log",
  webDir: "out",
  plugins: {
    LocalNotifications: {
      iconColor: "#0F766E",
    },
  },
};

export default config;
