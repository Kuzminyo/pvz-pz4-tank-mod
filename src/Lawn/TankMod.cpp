/*
 * Pz.Kpfw. IV tank mod for PvZ-Portable — see TankMod.h for the overview.
 *
 * SPDX-License-Identifier: LGPL-3.0-or-later
 */

#include "TankMod.h"
#include "Board.h"
#include "Zombie.h"
#include "SeedPacket.h"
#include "../LawnApp.h"
#include "../Resources.h"
#include "../PvzpLib/PvzpCommon.h"
#include "../PvzpLib/PvzpFoley.h"
#include "graphics/Graphics.h"
#include "graphics/GLImage.h"
#include "sound/SoundManager.h"
#include "sound/SoundInstance.h"
#include <algorithm>
#include <cmath>
#include <format>

using namespace Sexy;

namespace
{
	// --- tuning (game ticks: 100 per second)
	constexpr int   PUMP_COST_SUN      = 50;
	constexpr int   TANK_COST_OIL      = 200;
	constexpr int   GAS_COST_OIL       = 50;
	constexpr int   SHELLS_COST_OIL    = 20;
	constexpr int   START_OIL          = 50;
	constexpr int   OIL_PER_DROP       = 25;
	constexpr int   PUMP_INTERVAL      = 900;    // a drop every 9 s
	constexpr float PUMP_HEALTH        = 300.0f;
	constexpr float TANK_HEALTH        = 3000.0f;
	constexpr int   TANK_AMMO          = 6;
	constexpr float TANK_SPEED         = 1.1f;   // px per tick
	constexpr float FUEL_PER_TICK      = 0.035f; // 100 fuel ~ 29 s of driving
	constexpr float FUEL_PER_LANE      = 3.0f;
	constexpr int   LANE_TICKS         = 35;
	constexpr int   FIRE_COOLDOWN      = 110;
	constexpr float SHELL_SPEED        = 9.0f;
	constexpr int   SHELL_DAMAGE       = 900;
	constexpr int   SHELL_SPLASH       = 300;
	constexpr float SHELL_SPLASH_R     = 90.0f;
	constexpr float ZOMBIE_BITE        = 0.9f;   // HP per tick per zombie chewing on tank/pump
	constexpr int   TRACK_GRIND        = 2;      // damage per tick to zombies pressed against the tank
	constexpr int   TRACK_CRUSH        = 9;      // extra damage per tick while driving into them
	constexpr int   TANK_CELLS         = 3;

	// --- sprite geometry (tank frames are 380x182, see export_game.sh)
	constexpr float FRAME_W = 380, FRAME_H = 182;
	constexpr float TRACK_LEFT_IN_FRAME = 25;    // where the occupied area starts inside the frame
	constexpr float GROUND_IN_FRAME     = 171;   // track bottom inside the frame
	constexpr float MUZZLE_X = 312, MUZZLE_Y = 74;

	const char* kMod = "mods/pz4/";

	void DrawDim(Graphics* g, GLImage* img, float x, float y, Color c)
	{
		if (!img) return;
		g->SetColorizeImages(true);
		g->SetColor(c);
		g->DrawImageF(img, x, y);
		g->SetColorizeImages(false);
	}
}

TankMod::TankMod(Board* theBoard) : mBoard(theBoard), mApp((LawnApp*)gSexyAppBase)
{
	mOil = START_OIL;
}

TankMod::~TankMod()
{
	for (SoundInstance* s : { mLoopIdle, mLoopDrive })
		if (s) { s->Stop(); s->Release(); }
}

// ------------------------------------------------------------------ assets
GLImage* TankMod::Img(const std::string& theName)
{
	GLImage* anImage = mApp->GetImage(std::string(kMod) + theName, true);
	if (!anImage)
	{
		PvzpLogLn("TankMod: missing image {}{}.png", kMod, theName);
		return nullptr;
	}
	mOwned.emplace_back(anImage);
	return anImage;
}

intptr_t TankMod::Snd(const std::string& theName)
{
	intptr_t anId = mApp->mSoundManager->LoadSound(std::string(kMod) + "sounds/" + theName);
	if (anId < 0)
		PvzpLogLn("TankMod: missing sound {}sounds/{}.wav", kMod, theName);
	return anId;
}

void TankMod::Play(intptr_t theSound)
{
	if (theSound >= 0)
		mApp->PlaySample(theSound);
}

void TankMod::LoadAssets()
{
	if (mLoaded) return;
	mLoaded = true;
	for (int d = 0; d < 2; d++)
	{
		const std::string p = d ? "tank/dmg_" : "tank/";
		mImgIdle[d] = Img(p + "idle");
		for (int i = 0; i < 6; i++) mImgDrive[d][i] = Img(std::format("{}drive_{}", p, i));
		for (int i = 0; i < 4; i++) mImgShoot[d][i] = Img(std::format("{}shoot_{}", p, i));
		for (int i = 0; i < 3; i++) mImgBlood[d][i] = Img(std::format("{}blood_{}", p, i + 1));
	}
	for (int i = 0; i < 8; i++) mImgSmoke[i] = Img(std::format("tank/smoke_{}", i));
	for (int i = 0; i < 4; i++) mImgSplash[i] = Img(std::format("tank/splash_{}", i));
	for (int i = 0; i < 8; i++) mImgPump[i] = Img(std::format("pump_{}", i));
	const char* aCards[4] = { "card_pump", "card_tank", "card_gas", "card_shells" };
	for (int i = 0; i < 4; i++) mImgCard[i] = Img(aCards[i]);
	mImgDrop = Img("oil_drop");
	mImgBank = Img("oil_bank");
	mImgShell = Img("shell");

	mSndShot = Snd("tank_shot");
	mSndReload = Snd("tank_reload");
	mSndHit = Snd("zombie_hit_metal");
	mSndSplat = Snd("blood_splat");
	mSndDamage = Snd("tank_damage");
	mSndIdle = Snd("engine_idle_loop");
	mSndDrive = Snd("engine_drive_loop");
	if (mSndIdle >= 0) mLoopIdle = mApp->mSoundManager->GetSoundInstance(mSndIdle);
	if (mSndDrive >= 0) mLoopDrive = mApp->mSoundManager->GetSoundInstance(mSndDrive);
}

void TankMod::UpdateLoops(bool theAudible)
{
	const bool aDriving = mTank.mAlive && (mTank.mDriveHold > 0 || mTank.mLaneTimer > 0) && mTank.mFuel > 0;
	const double aIdleVol = (theAudible && mTank.mAlive && !aDriving) ? 0.45 : 0.0;
	const double aDriveVol = (theAudible && aDriving) ? 0.65 : 0.0;
	auto aApply = [](SoundInstance* s, double v)
	{
		if (!s) return;
		if (v > 0 && !s->IsPlaying()) s->Play(true, false);
		s->SetVolume(v);
	};
	aApply(mLoopIdle, aIdleVol);
	aApply(mLoopDrive, aDriveVol);
}

void TankMod::SilenceLoops()
{
	UpdateLoops(false);
}

// ------------------------------------------------------------------ helpers
bool TankMod::IsActive() const
{
	if (mApp->mGameMode == GameMode::GAMEMODE_CHALLENGE_ZEN_GARDEN || mApp->mGameMode == GameMode::GAMEMODE_TREE_OF_WISDOM)
		return false;
	if (mApp->IsPuzzleMode() || mApp->IsWallnutBowlingLevel() || mApp->IsWhackAZombieLevel() || mApp->IsFinalBossLevel())
		return false;
	if (mBoard->HasConveyorBeltSeedBank())
		return false;
	return true;
}

int TankMod::NumRows() const { return mBoard->StageHas6Rows() ? 6 : 5; }
bool TankMod::LaneUsable(int theRow) const
{
	return theRow >= 0 && theRow < NumRows() && mBoard->mPlantRow[theRow] == PlantRowType::PLANTROW_NORMAL;
}
float TankMod::RowTopY(int theRow) const { return (float)mBoard->GridToPixelY(0, theRow); }
float TankMod::MinTankX() const { return (float)mBoard->GridToPixelX(0, 0); }
float TankMod::MaxTankX() const { return (float)mBoard->GridToPixelX(9 - TANK_CELLS, 0); }

// Layout (top bar, between the seed bank and the Menu button which sits at x>=628, y<36):
//   oil bank 52x62 right next to the seed bank, 4 cards 36x50 in a row below the Menu button.
constexpr int BANK_W = 52, CARD_W = 36, CARD_H = 50, CARD_STEP = 38, CARD_Y = 36;
int TankMod::PanelX() const
{
	const int x = mBoard->mSeedBank->mX + mBoard->mSeedBank->mWidth + 2;
	return std::min(x, BOARD_WIDTH - BANK_W - 4 * CARD_STEP - 4);
}
int TankMod::CardX(int i) const { return PanelX() + BANK_W + 2 + i * CARD_STEP; }

int TankMod::CardCost(Tool t) const
{
	switch (t)
	{
	case Tool::PUMP:   return PUMP_COST_SUN;
	case Tool::TANK:   return TANK_COST_OIL;
	case Tool::GAS:    return GAS_COST_OIL;
	case Tool::SHELLS: return SHELLS_COST_OIL;
	default:           return 0;
	}
}

bool TankMod::CardEnabled(Tool t) const
{
	switch (t)
	{
	case Tool::PUMP:   return mBoard->mSunMoney >= PUMP_COST_SUN;
	case Tool::TANK:   return !mTank.mAlive && mOil >= TANK_COST_OIL;
	case Tool::GAS:    return mTank.mAlive && mOil >= GAS_COST_OIL && mTank.mFuel < 99.0f;
	case Tool::SHELLS: return mTank.mAlive && mOil >= SHELLS_COST_OIL && mTank.mAmmo < TANK_AMMO;
	default:           return false;
	}
}

bool TankMod::OccupiesCell(int theCol, int theRow) const
{
	for (const Pump& p : mPumps)
		if (!p.mDead && p.mCol == theCol && p.mRow == theRow)
			return true;
	if (mTank.mAlive && mTank.mRow == theRow)
	{
		const int aFirst = mBoard->PixelToGridX((int)mTank.mX + 5, (int)RowTopY(theRow) + 50);
		if (theCol >= aFirst && theCol < aFirst + TANK_CELLS)
			return true;
	}
	return false;
}

// ------------------------------------------------------------------ input
void TankMod::MouseMove(int x, int y)
{
	mMouseX = x;
	mMouseY = y;
}

bool TankMod::MouseDown(int x, int y, int theClickCount)
{
	if (!IsActive() || mApp->mGameScene != GameScenes::SCENE_PLAYING)
		return false;
	LoadAssets();
	mMouseX = x; mMouseY = y;

	if (theClickCount < 0)                                     // right click cancels the tool
	{
		if (mTool != Tool::NONE) { mTool = Tool::NONE; return true; }
		return false;
	}

	// cards
	for (int i = 0; i < 4; i++)
	{
		if (x >= CardX(i) && x < CardX(i) + CARD_W && y >= CARD_Y && y < CARD_Y + CARD_H)
		{
			const Tool t = static_cast<Tool>(i + 1);
			if (!CardEnabled(t))
			{
				mOutOfOilFlash = 70;
				mApp->PlaySample(Sexy::SOUND_BUZZER);
				return true;
			}
			if (t == Tool::GAS)
			{
				mOil -= GAS_COST_OIL;
				mTank.mFuel = 100.0f;
				Play(mSndReload);
				return true;
			}
			if (t == Tool::SHELLS)
			{
				mOil -= SHELLS_COST_OIL;
				mTank.mAmmo = TANK_AMMO;
				Play(mSndReload);
				return true;
			}
			mTool = (mTool == t) ? Tool::NONE : t;
			mApp->PlaySample(Sexy::SOUND_SEEDLIFT);
			return true;
		}
	}

	// oil drops: click to collect right away
	for (Drop& d : mDrops)
	{
		if (!d.mDead && !d.mFlying && std::abs(x - d.mX) < 22 && std::abs(y - d.mY) < 24)
		{
			d.mFlying = true; d.mFlyTimer = 0; d.mStartX = d.mX; d.mStartY = d.mY;
			mApp->PlayFoley(FoleyType::FOLEY_SUN);
			return true;
		}
	}

	// clicking on the tank fires it
	if (mTool == Tool::NONE && mTank.mAlive)
	{
		const float aTop = mTank.mY + 100 - GROUND_IN_FRAME + 30;
		if (x >= mTank.mX && x <= mTank.mX + 80 * TANK_CELLS && y >= aTop && y <= mTank.mY + 100)
		{
			Fire();
			return true;
		}
	}

	if (mTool == Tool::NONE)
		return false;

	const int aCol = mBoard->PixelToGridX(x, y), aRow = mBoard->PixelToGridY(x, y);
	if (aCol < 0 || aRow < 0 || !LaneUsable(aRow))
	{
		mApp->PlaySample(Sexy::SOUND_BUZZER);
		return true;
	}
	if (mTool == Tool::PUMP)
	{
		if (OccupiesCell(aCol, aRow) || mBoard->GetTopPlantAt(aCol, aRow, PlantPriority::TOPPLANT_ANY) != nullptr)
		{
			mApp->PlaySample(Sexy::SOUND_BUZZER);
			return true;
		}
		PlacePump(aCol, aRow);
	}
	else if (mTool == Tool::TANK)
	{
		PlaceTank(std::min(aCol, 9 - TANK_CELLS), aRow);
	}
	mTool = Tool::NONE;
	return true;
}

bool TankMod::KeyDown(KeyCode theKey)
{
	if (!IsActive() || !mTank.mAlive || mApp->mGameScene != GameScenes::SCENE_PLAYING || mBoard->mPaused)
		return false;
	const int k = static_cast<int>(theKey);
	if (k == 'W' || theKey == KeyCode::KEYCODE_UP || k == 'S' || theKey == KeyCode::KEYCODE_DOWN)
	{
		const int aDir = (k == 'W' || theKey == KeyCode::KEYCODE_UP) ? -1 : 1;
		if (mTank.mLaneTimer > 0) return true;
		int aRow = mTank.mRow + aDir;
		while (aRow >= 0 && aRow < NumRows() && !LaneUsable(aRow)) aRow += aDir;   // hop over water lanes
		if (!LaneUsable(aRow) || mTank.mFuel < FUEL_PER_LANE)
		{
			mApp->PlaySample(Sexy::SOUND_BUZZER);
			return true;
		}
		mTank.mFuel -= FUEL_PER_LANE;
		mTank.mTargetRow = aRow;
		mTank.mFromY = mTank.mY;
		mTank.mToY = RowTopY(aRow);
		mTank.mLaneTimer = LANE_TICKS;
		return true;
	}
	if (k == 'A' || theKey == KeyCode::KEYCODE_LEFT || k == 'D' || theKey == KeyCode::KEYCODE_RIGHT)
	{
		mTank.mDriveDir = (k == 'A' || theKey == KeyCode::KEYCODE_LEFT) ? -1 : 1;
		mTank.mDriveHold = 18;                                  // key repeat keeps it rolling
		return true;
	}
	if (k == 'F')
	{
		Fire();
		return true;
	}
	return false;
}

// ------------------------------------------------------------------ actions
void TankMod::PlacePump(int theCol, int theRow)
{
	mBoard->mSunMoney -= PUMP_COST_SUN;
	mPumps.push_back(Pump{ theCol, theRow, PUMP_HEALTH, PUMP_INTERVAL / 3, 0, 0, false });
	mApp->PlayFoley(FoleyType::FOLEY_PLANT);
}

void TankMod::PlaceTank(int theCol, int theRow)
{
	mOil -= TANK_COST_OIL;
	mTank = Tank();
	mTank.mAlive = true;
	mTank.mRow = mTank.mTargetRow = theRow;
	mTank.mX = (float)mBoard->GridToPixelX(theCol, theRow);
	mTank.mY = RowTopY(theRow);
	mTank.mHealth = TANK_HEALTH;
	mTank.mFuel = 100.0f;
	mTank.mAmmo = TANK_AMMO;
	mApp->PlayFoley(FoleyType::FOLEY_PLANT);
	Play(mSndReload);
}

void TankMod::Fire()
{
	if (!mTank.mAlive || mTank.mFireCooldown > 0) return;
	if (mTank.mAmmo <= 0)
	{
		mApp->PlaySample(Sexy::SOUND_BUZZER);
		mOutOfOilFlash = 70;
		return;
	}
	mTank.mAmmo--;
	mTank.mFireCooldown = FIRE_COOLDOWN;
	mTank.mShootFrame = 0;
	mTank.mShootTick = 0;
	const float aFrameX = mTank.mX - TRACK_LEFT_IN_FRAME, aFrameY = mTank.mY + 100 - GROUND_IN_FRAME;
	mShells.push_back(Shell{ aFrameX + MUZZLE_X, aFrameY + MUZZLE_Y, mTank.mRow, false });
	Play(mSndShot);
}

void TankMod::OnZombieKilled(float theX, float theY)
{
	(void)theX; (void)theY;
	mTank.mKills++;
	mTank.mSplashFrame = 0;
	mTank.mSplashTick = 0;
	Play(mSndSplat);
}

void TankMod::DestroyTank()
{
	const float cx = mTank.mX + 120, cy = mTank.mY + 50;
	mApp->AddPvzpParticle(cx, cy, Board::MakeRenderOrder(RenderLayer::RENDER_LAYER_PARTICLE, mTank.mRow, 0), ParticleEffect::PARTICLE_POWIE);
	mApp->PlayFoley(FoleyType::FOLEY_CHERRYBOMB);
	Play(mSndDamage);
	mTank.mAlive = false;
	UpdateLoops(false);
}

// zombies walking into [theLeft, theRight] on theRow are held at theRight, chew on the object,
// and (for the tank) get ground up by the tracks
void TankMod::BlockZombies(float theLeft, float theRight, int theRow, float theDamagePerTick, float& theHealth, int& theHitTimer, bool theGrind)
{
	int aChewing = 0;
	for (Zombie* aZombie : mBoard->mZombies)
	{
		if (aZombie->mDead || aZombie->IsDeadOrDying() || aZombie->mRow != theRow || aZombie->mMindControlled)
			continue;
		if (aZombie->mZombieType == ZombieType::ZOMBIE_BOSS || aZombie->mZombieType == ZombieType::ZOMBIE_BUNGEE ||
			aZombie->mZombieType == ZombieType::ZOMBIE_BALLOON || aZombie->mZombieType == ZombieType::ZOMBIE_DIGGER)
			continue;
		if (!aZombie->EffectedByDamage(127U))
			continue;

		const Rect aRect = aZombie->GetZombieRect();
		const float aFront = (float)aRect.mX, aBack = (float)(aRect.mX + aRect.mWidth);
		if (aFront < theRight - 8 && aBack > theLeft)
		{
			const float aPush = (theRight - 8) - aFront;
			if (aPush > 0 && aPush < 60) aZombie->mPosX += aPush;     // hold it at the front
			aChewing++;
			if (theGrind)
			{
				int aDamage = TRACK_GRIND;
				if (mTank.mDriveHold > 0 && mTank.mDriveDir > 0 && mTank.mFuel > 0) aDamage += TRACK_CRUSH;
				aZombie->TakeDamage(aDamage, 0U);
				if (aZombie->IsDeadOrDying())
					OnZombieKilled(aFront, (float)(aRect.mY + aRect.mHeight / 2));
			}
		}
	}
	if (aChewing > 0)
	{
		theHealth -= theDamagePerTick * aChewing;
		if (--theHitTimer <= 0)
		{
			theHitTimer = 55;
			Play(mSndHit);
			if (theGrind) mTank.mShakeTimer = 8;
		}
	}
}

// ------------------------------------------------------------------ update
void TankMod::Update()
{
	if (!IsActive() || mApp->mGameScene != GameScenes::SCENE_PLAYING)
	{
		UpdateLoops(false);
		return;
	}
	LoadAssets();
	if (mOutOfOilFlash > 0) mOutOfOilFlash--;
	UpdatePumps();
	UpdateDrops();
	UpdateTank();
	UpdateShells();
	UpdateLoops(true);
}

void TankMod::UpdatePumps()
{
	for (Pump& p : mPumps)
	{
		if (p.mDead) continue;
		p.mAnim++;
		const float aLeft = (float)mBoard->GridToPixelX(p.mCol, p.mRow);
		BlockZombies(aLeft, aLeft + 80, p.mRow, ZOMBIE_BITE, p.mHealth, p.mHitTimer, false);
		if (p.mHealth <= 0)
		{
			p.mDead = true;
			mApp->PlaySample(Sexy::SOUND_GULP);
			continue;
		}
		if (--p.mTimer <= 0)
		{
			p.mTimer = PUMP_INTERVAL;
			const float x = aLeft + 40, y = RowTopY(p.mRow) + 25;
			mDrops.push_back(Drop{ x, y, -3.2f, x, y, 0, 0, OIL_PER_DROP, false, false });
		}
	}
	std::erase_if(mPumps, [](const Pump& p) { return p.mDead; });
}

void TankMod::UpdateDrops()
{
	const float aBankX = (float)PanelX() + BANK_W / 2, aBankY = 24;
	for (Drop& d : mDrops)
	{
		if (d.mDead) continue;
		d.mAge++;
		if (!d.mFlying)
		{
			if (d.mAge < 40) { d.mY += d.mVY; d.mVY += 0.16f; d.mX += 0.6f; }   // pops out of the pump
			if (d.mAge > 260) { d.mFlying = true; d.mFlyTimer = 0; d.mStartX = d.mX; d.mStartY = d.mY; }  // auto-collect
		}
		else
		{
			d.mFlyTimer++;
			const float t = std::min(1.0f, d.mFlyTimer / 45.0f), e = t * t * (3 - 2 * t);
			d.mX = d.mStartX + (aBankX - d.mStartX) * e;
			d.mY = d.mStartY + (aBankY - d.mStartY) * e;
			if (t >= 1.0f) { d.mDead = true; mOil += d.mValue; }
		}
	}
	std::erase_if(mDrops, [](const Drop& d) { return d.mDead; });
}

void TankMod::UpdateTank()
{
	Tank& t = mTank;
	if (!t.mAlive) return;

	// lane change
	if (t.mLaneTimer > 0)
	{
		t.mLaneTimer--;
		const float k = 1.0f - t.mLaneTimer / (float)LANE_TICKS, e = k * k * (3 - 2 * k);
		t.mY = t.mFromY + (t.mToY - t.mFromY) * e;
		if (t.mLaneTimer == 0) { t.mRow = t.mTargetRow; t.mY = t.mToY; }
	}

	// driving
	if (t.mDriveHold > 0)
	{
		t.mDriveHold--;
		if (t.mFuel > 0)
		{
			t.mX = std::clamp(t.mX + TANK_SPEED * t.mDriveDir, MinTankX(), MaxTankX());
			t.mFuel = std::max(0.0f, t.mFuel - FUEL_PER_TICK);
		}
	}
	if ((t.mDriveHold > 0 && t.mFuel > 0) || t.mLaneTimer > 0)
	{
		if (++t.mDriveTick >= 5) { t.mDriveTick = 0; t.mDriveFrame = (t.mDriveFrame + (t.mDriveDir >= 0 ? 1 : 5)) % 6; }
	}

	// shooting animation
	if (t.mFireCooldown > 0) t.mFireCooldown--;
	if (t.mShootFrame >= 0 && ++t.mShootTick >= 6) { t.mShootTick = 0; if (++t.mShootFrame > 3) t.mShootFrame = -1; }
	if (t.mSplashFrame >= 0 && ++t.mSplashTick >= 6) { t.mSplashTick = 0; if (++t.mSplashFrame > 3) t.mSplashFrame = -1; }
	if (++t.mSmokeTick >= 9) { t.mSmokeTick = 0; t.mSmokeFrame = (t.mSmokeFrame + 1) % 8; }
	if (t.mShakeTimer > 0) t.mShakeTimer--;

	// zombies vs tank (only while it sits in a lane)
	if (t.mLaneTimer == 0)
		BlockZombies(t.mX, t.mX + 80 * TANK_CELLS, t.mRow, ZOMBIE_BITE, t.mHealth, t.mHitTimer, true);

	if (!t.mDamagedSoundPlayed && t.mHealth < TANK_HEALTH * 0.5f)
	{
		t.mDamagedSoundPlayed = true;
		Play(mSndDamage);
		mApp->AddPvzpParticle(t.mX + 60, t.mY + 30, Board::MakeRenderOrder(RenderLayer::RENDER_LAYER_PARTICLE, t.mRow, 0), ParticleEffect::PARTICLE_POWIE);
	}
	if (t.mHealth <= 0)
		DestroyTank();
}

void TankMod::UpdateShells()
{
	for (Shell& s : mShells)
	{
		if (s.mDead) continue;
		s.mX += SHELL_SPEED;
		if (s.mX > BOARD_WIDTH + 40) { s.mDead = true; continue; }

		Zombie* aHit = nullptr;
		for (Zombie* aZombie : mBoard->mZombies)
		{
			if (aZombie->mDead || aZombie->IsDeadOrDying() || aZombie->mRow != s.mRow || aZombie->mMindControlled || !aZombie->EffectedByDamage(127U))
				continue;
			const Rect r = aZombie->GetZombieRect();
			if (s.mX + 12 >= r.mX && s.mX <= r.mX + r.mWidth) { aHit = aZombie; break; }
		}
		if (!aHit) continue;

		s.mDead = true;
		const bool aWasAlive = !aHit->IsDeadOrDying();
		aHit->TakeDamage(SHELL_DAMAGE, 0U);
		if (aWasAlive && aHit->IsDeadOrDying()) OnZombieKilled(s.mX, s.mY);
		for (Zombie* aZombie : mBoard->mZombies)                   // splash
		{
			if (aZombie == aHit || aZombie->mDead || aZombie->IsDeadOrDying() || aZombie->mMindControlled || aZombie->mRow != s.mRow)
				continue;
			const Rect r = aZombie->GetZombieRect();
			if (std::abs(r.mX + r.mWidth / 2 - s.mX) < SHELL_SPLASH_R)
			{
				aZombie->TakeDamage(SHELL_SPLASH, 0U);
				if (aZombie->IsDeadOrDying()) OnZombieKilled((float)r.mX, s.mY);
			}
		}
		mApp->AddPvzpParticle(s.mX, s.mY, Board::MakeRenderOrder(RenderLayer::RENDER_LAYER_PARTICLE, s.mRow, 0), ParticleEffect::PARTICLE_POWIE);
		mApp->PlayFoley(FoleyType::FOLEY_CHERRYBOMB);
	}
	std::erase_if(mShells, [](const Shell& s) { return s.mDead; });
}

// ------------------------------------------------------------------ drawing
void TankMod::AddRenderItems(RenderItem* theList, int& theCount)
{
	if (!IsActive() || !mLoaded) return;
	for (size_t i = 0; i < mPumps.size(); i++)
	{
		RenderItem& r = theList[theCount++];
		r.mRenderObjectType = RenderObjectType::RENDER_ITEM_TANKMOD;
		r.mZPos = Board::MakeRenderOrder(RenderLayer::RENDER_LAYER_PLANT, mPumps[i].mRow, 0);
		r.mBoardGridY = (int)i;
	}
	if (mTank.mAlive)
	{
		const int aRow = std::max(mTank.mRow, mTank.mTargetRow);
		RenderItem& r = theList[theCount++];
		r.mRenderObjectType = RenderObjectType::RENDER_ITEM_TANKMOD;
		r.mZPos = Board::MakeRenderOrder(RenderLayer::RENDER_LAYER_ZOMBIE, aRow, -1);
		r.mBoardGridY = 1000;
	}
}

void TankMod::DrawRenderItem(Graphics* g, int theId)
{
	if (theId == 1000) DrawTank(g);
	else if (theId >= 0 && theId < (int)mPumps.size()) DrawPump(g, mPumps[theId]);
}

void TankMod::DrawPump(Graphics* g, const Pump& p)
{
	GLImage* img = mImgPump[(p.mAnim / 7) % 8];
	if (!img) return;
	const float x = (float)mBoard->GridToPixelX(p.mCol, p.mRow) - 10, y = RowTopY(p.mRow) + 4;
	if (p.mHealth < PUMP_HEALTH * 0.999f && p.mHitTimer > 45)
		DrawDim(g, img, x, y, Color(255, 180, 180));                 // flash when chewed
	else
		g->DrawImageF(img, x, y);
}

void TankMod::DrawTank(Graphics* g)
{
	const Tank& t = mTank;
	const int d = t.mHealth < TANK_HEALTH * 0.5f ? 1 : 0;
	GLImage* body = mImgIdle[d];
	if (t.mShootFrame >= 0) body = mImgShoot[d][t.mShootFrame];
	else if ((t.mDriveHold > 0 && t.mFuel > 0) || t.mLaneTimer > 0) body = mImgDrive[d][t.mDriveFrame];
	const float aShake = t.mShakeTimer > 0 ? ((t.mShakeTimer % 2) ? 2.0f : -2.0f) : 0.0f;
	const float x = t.mX - TRACK_LEFT_IN_FRAME + aShake, y = t.mY + 100 - GROUND_IN_FRAME;

	if (body) g->DrawImageF(body, x, y);
	const int aBlood = t.mKills >= 12 ? 3 : t.mKills >= 6 ? 2 : t.mKills >= 2 ? 1 : 0;
	if (aBlood > 0 && mImgBlood[d][aBlood - 1]) g->DrawImageF(mImgBlood[d][aBlood - 1], x, y);
	if (t.mSplashFrame >= 0 && mImgSplash[t.mSplashFrame]) g->DrawImageF(mImgSplash[t.mSplashFrame], x, y);
	if (d && mImgSmoke[t.mSmokeFrame]) g->DrawImageF(mImgSmoke[t.mSmokeFrame], x, y);

	// HP / fuel bars + ammo, like in the video
	const int bx = (int)(t.mX + 40), by = (int)(y + 8), bw = 150;
	g->SetColor(Color(42, 31, 18)); g->FillRect(bx - 2, by - 2, bw + 4, 18);
	g->SetColor(Color(70, 40, 25)); g->FillRect(bx, by, bw, 6); g->FillRect(bx, by + 8, bw, 6);
	g->SetColor(Color(216, 50, 42)); g->FillRect(bx, by, (int)(bw * std::max(0.0f, t.mHealth) / TANK_HEALTH), 6);
	g->SetColor(Color(240, 198, 55)); g->FillRect(bx, by + 8, (int)(bw * t.mFuel / 100.0f), 6);
	const std::string aAmmo = std::format("AMMO {}/{}", t.mAmmo, TANK_AMMO);
	PvzpDrawString(g, aAmmo, bx + 1, by + 33, FONT_CONTINUUMBOLD14, Color(30, 22, 10), DS_ALIGN_LEFT);
	PvzpDrawString(g, aAmmo, bx, by + 32, FONT_CONTINUUMBOLD14, t.mAmmo > 0 ? Color(255, 255, 255) : Color(255, 90, 80), DS_ALIGN_LEFT);
}

void TankMod::DrawUI(Graphics* g)
{
	if (!IsActive() || mApp->mGameScene != GameScenes::SCENE_PLAYING) return;
	LoadAssets();
	if (mBoard->mPaused) UpdateLoops(false);

	// shells in flight
	for (const Shell& s : mShells)
		if (mImgShell) g->DrawImageF(mImgShell, s.mX, s.mY - 6);

	// oil bank + cards
	const int px = PanelX();
	if (mImgBank) g->DrawImageF(mImgBank, (float)px, 0);
	const Color aOilColor = (mOutOfOilFlash > 0 && mOutOfOilFlash % 20 < 10) ? Color(255, 0, 0) : Color(0, 0, 0);
	PvzpDrawString(g, std::to_string(mOil), px + BANK_W / 2, 56, FONT_CONTINUUMBOLD14, aOilColor, DS_ALIGN_CENTER);
	for (int i = 0; i < 4; i++)
	{
		const Tool t = static_cast<Tool>(i + 1);
		const float cx = (float)CardX(i), cy = CARD_Y;
		if (CardEnabled(t)) g->DrawImageF(mImgCard[i], cx, cy);
		else DrawDim(g, mImgCard[i], cx, cy, Color(120, 120, 120));
		if (mTool == t) { g->SetColor(Color(0, 0, 0, 90)); g->FillRect((int)cx + 1, (int)cy + 1, CARD_W - 2, CARD_H - 2); }
		PvzpDrawString(g, std::to_string(CardCost(t)), (int)cx + 12, (int)cy + 46, FONT_PICO129, Color(0, 0, 0), DS_ALIGN_LEFT);
	}
	if (mTank.mAlive)
	{
		const char* aHelp = "W/S - lane    A/D - drive    F or click the tank - fire";
		PvzpDrawString(g, aHelp, 9, BOARD_HEIGHT - 5, FONT_PICO129, Color(0, 0, 0), DS_ALIGN_LEFT);
		PvzpDrawString(g, aHelp, 8, BOARD_HEIGHT - 6, FONT_PICO129, Color(255, 255, 255), DS_ALIGN_LEFT);
	}

	// oil drops
	for (const Drop& d : mDrops)
		if (mImgDrop) g->DrawImageF(mImgDrop, d.mX - 18, d.mY - 21);

	// placement ghost
	if (mTool == Tool::PUMP || mTool == Tool::TANK)
	{
		const int aCol = mBoard->PixelToGridX(mMouseX, mMouseY), aRow = mBoard->PixelToGridY(mMouseX, mMouseY);
		if (aCol >= 0 && aRow >= 0 && LaneUsable(aRow))
		{
			if (mTool == Tool::PUMP)
				DrawDim(g, mImgPump[0], (float)mBoard->GridToPixelX(aCol, aRow) - 10, RowTopY(aRow) + 4, Color(255, 255, 255, 120));
			else
				DrawDim(g, mImgIdle[0], (float)mBoard->GridToPixelX(std::min(aCol, 9 - TANK_CELLS), aRow) - TRACK_LEFT_IN_FRAME, RowTopY(aRow) + 100 - GROUND_IN_FRAME, Color(255, 255, 255, 120));
		}
		DrawDim(g, mImgCard[mTool == Tool::PUMP ? 0 : 1], (float)mMouseX - CARD_W / 2, (float)mMouseY - CARD_H / 2, Color(255, 255, 255, 200));
	}
}
