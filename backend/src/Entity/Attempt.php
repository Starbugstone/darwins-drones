<?php

namespace App\Entity;

use App\Challenge\Division;
use App\Challenge\Outcome;
use App\Challenge\State;
use App\Challenge\Verdict;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * One try of a player in a race. Only Attempts makes and changes them, straight in the database.
 *
 * The brain and the recording are large. Name the columns that you need instead of loading whole attempts.
 */
#[ORM\Entity]
// The job looks every minute for those that wait, and for those that are too old.
#[ORM\Index(name: 'attempt_state', columns: ['state'])]
#[ORM\Index(name: 'attempt_race_state', columns: ['race_id', 'state'])]
#[ORM\Index(name: 'attempt_race_shown', columns: ['race_id', 'shown_at'])]
#[ORM\UniqueConstraint(name: 'attempt_same_brain', columns: ['race_id', 'player_id', 'fingerprint'])]
class Attempt
{
    private const MEDIUMBLOB = 16_777_215;

    #[ORM\Id, ORM\Column(type: UuidType::NAME)]
    public readonly Uuid $id;

    /** Tells whether the player has sent this brain before. It stays when the brain goes. */
    #[ORM\Column(length: 64)]
    public readonly string $fingerprint;

    #[ORM\Column(length: 20)]
    public readonly State $state;

    /** How often its flight has begun. It counts before the flight, so a brain that takes the job down with it can't do that forever. */
    #[ORM\Column(type: 'smallint', options: ['default' => 0])]
    public readonly int $starts;

    /** Until then, the player may not notice that the flight is over. Never compare it anywhere but in State::seen(). */
    #[ORM\Column(nullable: true)]
    public readonly ?\DateTimeImmutable $shownAt;

    // The rest is empty until it has flown. See Result.

    #[ORM\Column(length: 20, nullable: true)]
    public readonly ?Outcome $outcome;

    #[ORM\Column(type: 'smallint', nullable: true)]
    public readonly ?int $hp;

    /** @var list<array{int, int}>|null */
    #[ORM\Column(nullable: true)]
    public readonly ?array $gates;

    #[ORM\Column(nullable: true)]
    public readonly ?int $ms;

    /** No player may ever learn this, not even roughly. */
    #[ORM\Column(nullable: true)]
    public readonly ?int $reached;

    #[ORM\Column(length: 20, nullable: true)]
    public readonly ?Verdict $verdict;

    /** The whole flight, for the replay after the race. It shows the cave. Only a run that is saved, or may be, has one. */
    #[ORM\Column(type: 'blob', length: self::MEDIUMBLOB, nullable: true)]
    public readonly mixed $recording;

    public function __construct(
        #[ORM\ManyToOne, ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')] public readonly Race $race,
        #[ORM\ManyToOne, ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')] public readonly Player $player,
        #[ORM\Column] public readonly \DateTimeImmutable $sentAt,
        #[ORM\Column(length: 20)] public readonly string $drone,
        /** Goes together with the recording. */
        #[ORM\Column(type: 'blob', length: self::MEDIUMBLOB, nullable: true)] public readonly mixed $brain,
        #[ORM\Column(length: 10, options: ['default' => 'advanced'])] public readonly Division $division = Division::Advanced,
    ) {
        $this->id = Uuid::v4();
        $this->fingerprint = hash('sha256', "$drone\0$brain");
        $this->state = State::Waiting;
        $this->starts = 0;
        $this->shownAt = $this->outcome = $this->hp = $this->gates = $this->ms = $this->reached = $this->verdict = $this->recording = null;
    }
}
