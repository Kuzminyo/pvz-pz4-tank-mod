/*
 * Pz.Kpfw. IV tank mod for PvZ-Portable.
 *
 * Adds a second resource (oil), oil pumps (bought with sun), and a player-driven tank:
 *   W/S  - change lane, A/D - drive back/forward (uses fuel), F - fire a shell (uses ammo).
 * Cards: Oil Pump (50 sun), Tank (200 oil), Gas Canister (50 oil, refuel), Tank Shells (20 oil, 6 ammo).
 * Zombies are blocked by the tank and pumps, chew on them, and get ground up by the tracks;
 * the tank gets bloodier with every kill, smokes when damaged, and explodes at 0 HP.
 *
 * All assets are loaded from mods/pz4/ next to the executable (see mods/pz4/README.md).
 *
 * SPDX-License-Identifier: LGPL-3.0-or-later
 */

#ifndef PVZP_LAWN_TANKMOD_H
#define PVZP_LAWN_TANKMOD_H

#include <cstdint>
#include <memory>
#include <string>
#include <vector>
#include "misc/KeyCodes.h"

class LawnApp;
class Board;
class RenderItem;
namespace Sexy
{
	class Graphics;
	class GLImage;
	class SoundInstance;
};

class TankMod
{
public:
	enum class Tool { NONE, PUMP, TANK, GAS, SHELLS };

	explicit TankMod(Board* theBoard);
	~TankMod();

	bool				IsActive() const;							// mod enabled for the current game mode
	void				Update();									// called from Board::UpdateGameObjects
	void				AddRenderItems(RenderItem* theList, int& theCount);
	void				DrawRenderItem(Sexy::Graphics* g, int theId);
	void				DrawUI(Sexy::Graphics* g);					// panel, cards, drops, shells, cursor ghost
	bool				MouseDown(int x, int y, int theClickCount);	// true = handled, board must ignore it
	void				MouseMove(int x, int y);
	bool				KeyDown(Sexy::KeyCode theKey);				// true = handled
	bool				OccupiesCell(int theCol, int theRow) const;	// blocks normal planting there
	void				SilenceLoops();

private:
	struct Pump    { int mCol, mRow; float mHealth; int mTimer, mAnim, mHitTimer; bool mDead; };
	struct Drop    { float mX, mY, mVY, mStartX, mStartY; int mAge, mFlyTimer, mValue; bool mFlying, mDead; };
	struct Shell   { float mX, mY; int mRow; bool mDead; };

	struct Tank
	{
		bool	mAlive = false;
		float	mX = 0, mY = 0;				// left of the occupied area / top of the row
		int		mRow = 0, mTargetRow = 0;
		float	mFromY = 0, mToY = 0;
		int		mLaneTimer = 0;				// >0 while changing lanes
		float	mHealth = 0, mFuel = 0;
		int		mAmmo = 0;
		int		mFireCooldown = 0, mShootFrame = -1, mShootTick = 0;
		int		mDriveDir = 0, mDriveHold = 0, mDriveFrame = 0, mDriveTick = 0;
		int		mKills = 0, mSplashFrame = -1, mSplashTick = 0, mSmokeFrame = 0, mSmokeTick = 0;
		int		mHitTimer = 0, mShakeTimer = 0;
		bool	mDamagedSoundPlayed = false;
	};

	Board*				mBoard;
	LawnApp*			mApp;
	bool				mLoaded = false;
	int					mOil = 0;
	Tool				mTool = Tool::NONE;
	int					mMouseX = 0, mMouseY = 0;
	int					mOutOfOilFlash = 0;
	std::vector<Pump>	mPumps;
	std::vector<Drop>	mDrops;
	std::vector<Shell>	mShells;
	Tank				mTank;

	// assets
	std::vector<std::unique_ptr<Sexy::GLImage>> mOwned;
	Sexy::GLImage*		mImgIdle[2] = {};
	Sexy::GLImage*		mImgDrive[2][6] = {};
	Sexy::GLImage*		mImgShoot[2][4] = {};
	Sexy::GLImage*		mImgBlood[2][3] = {};
	Sexy::GLImage*		mImgSmoke[8] = {};
	Sexy::GLImage*		mImgSplash[4] = {};
	Sexy::GLImage*		mImgPump[8] = {};
	Sexy::GLImage*		mImgCard[4] = {};
	Sexy::GLImage*		mImgDrop = nullptr;
	Sexy::GLImage*		mImgBank = nullptr;
	Sexy::GLImage*		mImgShell = nullptr;
	intptr_t			mSndShot = -1, mSndReload = -1, mSndHit = -1, mSndSplat = -1, mSndDamage = -1, mSndIdle = -1, mSndDrive = -1;
	Sexy::SoundInstance* mLoopIdle = nullptr;
	Sexy::SoundInstance* mLoopDrive = nullptr;

	void				LoadAssets();
	Sexy::GLImage*		Img(const std::string& theName);
	intptr_t			Snd(const std::string& theName);
	void				Play(intptr_t theSound);
	void				UpdateLoops(bool theAudible);

	int					PanelX() const;
	int					CardX(int i) const;
	int					CardCost(Tool t) const;
	bool				CardEnabled(Tool t) const;
	bool				LaneUsable(int theRow) const;
	int					NumRows() const;
	float				RowTopY(int theRow) const;
	float				MinTankX() const;
	float				MaxTankX() const;

	void				PlacePump(int theCol, int theRow);
	void				PlaceTank(int theCol, int theRow);
	void				Fire();
	void				UpdateTank();
	void				UpdatePumps();
	void				UpdateDrops();
	void				UpdateShells();
	void				BlockZombies(float theLeft, float theRight, int theRow, float theDamagePerTick, float& theHealth, int& theHitTimer, bool theGrind);
	void				OnZombieKilled(float theX, float theY);
	void				DestroyTank();
	void				DrawTank(Sexy::Graphics* g);
	void				DrawPump(Sexy::Graphics* g, const Pump& p);
};

#endif
