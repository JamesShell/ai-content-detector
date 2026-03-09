import { saveCredentials, loadCredentials } from "../config";

const apiUserInput = document.getElementById("apiUser") as HTMLInputElement;
const apiSecretInput = document.getElementById("apiSecret") as HTMLInputElement;
const saveBtn = document.getElementById("saveBtn") as HTMLButtonElement;
const savedMsg = document.getElementById("savedMsg") as HTMLDivElement;

// Load existing values.
loadCredentials().then((creds) => {
  if (creds) {
    apiUserInput.value = creds.apiUser;
    apiSecretInput.value = creds.apiSecret;
  }
});

saveBtn.addEventListener("click", async () => {
  await saveCredentials({
    apiUser: apiUserInput.value.trim(),
    apiSecret: apiSecretInput.value.trim(),
  });
  savedMsg.style.display = "block";
  setTimeout(() => (savedMsg.style.display = "none"), 2000);
});
