#!/bin/sh
set -eu

# Seed 42, normal run 71: the hub used to pull against fingers left on the
# other side of the machine. The last delivery should complete AB1C.
tear test test/password.tear.ts --test password --replay \
  tpbt1_VFBCVAEBe_rVbk3Ey60YAAYLAAAAAAALDQAAAAAABgoAAAAAAAkNAAAAAAAGBwAAAAAABQcAAAAAAAQFAAAAAAABBQAAAAAAAAYAAAAAAAQGAAAAAAAEBQAAAAAAAQUAAAAAAAQLAAAAAAAEDQAAAAAAAA0AAAAAAAQNAAAAAAAGDQAAAAAABAYAAAAAAAEHAAAAAAAEBgAAAAAAAQcAAAAAAAQNAAAAAAAADQAAAAAABA0AAAAAO1LPVw

# Seed 42, reduced-motion run 21: a returned M spawned inside all four
# chute walls. It should go back to the pile and let the F through.
tear test test/calm.tear.ts --test calm --replay \
  tpbt1_VFBCVAEBzqBSdiFa6_8JAAAMAAAAAAAMDQAAAAAABQ4AAAAAAAcMAAAAAAAEBgAAAAAAAAcAAAAAAAUHAAAAAAAEBwAAAAAAAQcAAAAApm_Hew
