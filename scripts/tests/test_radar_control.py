"""Exercise the fixed Radar capability without changing Docker or systemd."""
import importlib.machinery
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import call, patch


HELPER = Path(__file__).resolve().parents[2] / "deploy/fuyao-admin/fuyao-radar-control"
loader = importlib.machinery.SourceFileLoader("radar_control", str(HELPER))
module = importlib.util.module_from_spec(importlib.util.spec_from_loader(loader.name, loader))
loader.exec_module(module)

CURRENT = f"apple-watch-challenge-radar:{'1' * 40}"
CANDIDATE = f"apple-watch-challenge-radar:{'2' * 40}"


class RadarControlTest(unittest.TestCase):
    def test_only_fixed_operations_and_bounded_logs(self):
        for request in [
            {"op": "action", "action": "isolate"},
            {"op": "action", "action": "deploy", "image": "remote.example/anything"},
            {"op": "logs", "source": "deployment", "tail": True},
            {"op": "logs", "source": "other.service", "tail": 50},
            {"op": "logs", "source": "runtime", "tail": 501},
        ]:
            self.assertEqual(module.control(request), {"error": "rejected"})

    def test_missing_container_has_no_runtime_logs(self):
        with patch.object(module, "container", return_value=None):
            self.assertEqual(module.read_logs("runtime", 20), {"text": "", "truncated": False})

    def test_deployment_logs_use_the_dedicated_bounded_file(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(module, "ROOT", Path(directory)):
            self.assertEqual(module.read_logs("deployment", 20), {"text": "", "truncated": False})
            log = Path(directory) / "operations.log"
            log.write_bytes(b"old event\n" * (module.MAX_OPERATION_LOG_BYTES // 8))
            with patch("builtins.print"):
                module.report("Radar restarted")
            self.assertLessEqual(log.stat().st_size, module.MAX_OPERATION_LOG_BYTES)
            self.assertEqual(log.stat().st_mode & 0o777, 0o600)
            newest = module.read_logs("deployment", 1)
            self.assertTrue(newest["truncated"])
            self.assertTrue(newest["text"].endswith(" Radar restarted\n"))

    def test_deploy_receipt_outlives_systemd_unit_unload(self):
        states = {action: {"ActiveState": "inactive"} for action in module.ACTIONS}
        with tempfile.TemporaryDirectory() as directory, patch.object(module, "ROOT", Path(directory)):
            receipt = Path(directory) / "deployment-result"
            self.assertEqual(module.status(states)["deployment"], "idle")
            module.write_control_file(receipt, "succeeded")
            self.assertEqual(module.status(states)["deployment"], "succeeded")
            module.write_control_file(receipt, "running")
            self.assertEqual(module.status(states)["deployment"], "failed")
            states["deploy"]["ActiveState"] = "activating"
            running = module.status(states)
            self.assertEqual(running["deployment"], "running")
            self.assertEqual(running["operation"], "deploy")

    def test_deploy_consumes_admitted_image_and_restores_previous_on_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            pending = Path(directory) / "admitted"
            pending.write_text(CANDIDATE, encoding="ascii")
            with (
                patch.object(module, "ADMITTED", pending),
                patch.object(module, "legacy_quiesced", return_value=True),
                patch.object(module, "assert_image_loaded") as verify,
                patch.object(module, "container", return_value={"image": CURRENT, "state": "running"}),
                patch.object(module, "compose", side_effect=[module.Failure("test"), ""]) as compose,
                patch.object(module, "report"),
            ):
                with self.assertRaises(module.Failure):
                    module.deploy()
                self.assertFalse(pending.exists())
                self.assertEqual(verify.call_args_list, [call(CANDIDATE), call(CURRENT)])
                self.assertEqual([args.args[0] for args in compose.call_args_list], [CANDIDATE, CURRENT])

    def test_successful_deployment_reserves_its_rollback_image(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            pending = root / "admitted"
            pending.write_text(CANDIDATE, encoding="ascii")
            with (
                patch.object(module, "ROOT", root),
                patch.object(module, "ADMITTED", pending),
                patch.object(module, "legacy_quiesced", return_value=True),
                patch.object(module, "assert_image_loaded"),
                patch.object(module, "container", return_value={"image": CURRENT, "state": "running"}),
                patch.object(module, "compose"),
                patch.object(module, "report"),
            ):
                module.deploy()
                self.assertEqual(module.read_image(root / "previous-image"), CURRENT)

    def test_active_legacy_timer_blocks_deploy_before_docker(self):
        with tempfile.TemporaryDirectory() as directory:
            pending = Path(directory) / "admitted"
            pending.write_text(CANDIDATE, encoding="ascii")
            with (
                patch.object(module, "ADMITTED", pending),
                patch.object(module, "legacy_quiesced", return_value=False),
                patch.object(module, "compose") as compose,
            ):
                with self.assertRaises(module.Failure):
                    module.deploy()
                compose.assert_not_called()
                self.assertFalse(pending.exists())


if __name__ == "__main__":
    unittest.main()
